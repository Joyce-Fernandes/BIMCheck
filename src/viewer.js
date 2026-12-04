import { openReviewReport } from './review-report.mjs';
import { buildModelCatalog, mountExplorer } from './model-explorer.mjs';
import { mountModelTable } from './model-table.mjs';
import { mountReviewBackup } from './review-backup-ui.mjs';
import { mountSavedViews } from './saved-views-ui.mjs';
import { createCutGuides } from './cut-guides.mjs';
import { mountMeasurementTool } from './measurement-tool.mjs';
import { supportsMeasurementUnits } from './measurements.mjs';
import {
  mountSectionCuts,
  defaultCuts,
  pointSurvivesCuts,
} from './section-cuts.mjs';
import { viewerGuide } from './guide.mjs';
import { saveSnapshot, exportBCF } from './bcf.mjs';
import { createReviewEditor } from './review-editor.mjs';
import * as THREE from './vendor/three.module.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import * as IFC from './vendor/web-ifc-api.js';
import { readModel } from './model-store.mjs';
import { VIEWER_LIMIT } from './limits.mjs';
import { extractGeometry, verifyIssue } from './ifc-geometry.mjs';
import { createPropertyReader } from './ifc-properties.mjs';
import {
  createValidationIndex,
  resolveSelection,
  isSelectionClick,
} from './inspector-selection.mjs';
import { renderProperties } from './property-panel.mjs';
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const showReview = createReviewEditor();
const viewport = $('viewport');
let renderer,
  controls,
  observer,
  scene,
  camera,
  group,
  selectedId,
  api,
  model,
  propertyReader,
  validation;
let selectionVersion = 0,
  closed = false;
const yieldFrame = () =>
  new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  ).then(() => {
    if (closed) throw new Error('Viewer closed.');
  });
const parts = new Map();
let selectedIds = new Set();
function selectedParts() {
  return [...selectedIds].flatMap((id) => parts.get(id) || []);
}
const contextMaterial = new THREE.MeshPhongMaterial({
  color: 0xa8b1c8,
  side: THREE.DoubleSide,
  transparent: true,
  opacity: 0.14,
  depthWrite: false,
});
const highlight = new THREE.MeshPhongMaterial({
  color: 0xee9634,
  emissive: 0x000000,
  side: THREE.DoubleSide,
  depthTest: false,
});
const statusMaterials = Object.fromEntries(
  Object.entries({
    Passed: 0x348969,
    Failed: 0xc7475c,
    Unchecked: 0x929bad,
  }).map(([key, color]) => [
    key,
    new THREE.MeshPhongMaterial({ color, side: THREE.DoubleSide }),
  ])
);
let measurementTool,
  cutGuides,
  sectionCuts,
  activeCutPlanes = [],
  savedViews,
  reviewBackup,
  explorer,
  modelTable,
  filterIds = null,
  visualDiff = null;
const changeMaterials = Object.fromEntries(
  Object.entries({
    new: 0xc7475c,
    persisting: 0xd39b32,
    resolved: 0x348969,
    unchanged: 0x929bad,
  }).map(([key, color]) => [
    key,
    new THREE.MeshPhongMaterial({ color, side: THREE.DoubleSide }),
  ])
);
function fitIds(ids) {
  const box = new THREE.Box3();
  for (const id of ids)
    for (const child of propertyReader.geometryIds(id))
      for (const mesh of parts.get(child) || [])
        box.union(new THREE.Box3().setFromObject(mesh));
  fit(box);
}
let isolated = false;
function message(text) {
  $('message').textContent = text;
  $('message').hidden = !text;
}
function draw() {
  if (!renderer) return;
  renderer.render(scene, camera);
  if (measurementTool) {
    measurementTool.update();
    const planes = renderer.clippingPlanes;
    renderer.clippingPlanes = [];
    renderer.autoClear = false;
    renderer.render(measurementTool.scene, camera);
    renderer.autoClear = true;
    renderer.clippingPlanes = planes;
  }
  if (cutGuides && !$('section-cuts').hidden) {
    const planes = renderer.clippingPlanes;
    renderer.clippingPlanes = [];
    renderer.autoClear = false;
    renderer.render(cutGuides.scene, camera);
    renderer.autoClear = true;
    renderer.clippingPlanes = planes;
  }
}
function fit(box) {
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.2);
  const halfFov = Math.min(
    THREE.MathUtils.degToRad(camera.fov / 2),
    Math.atan(
      Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect
    )
  );
  const distance = (radius / Math.sin(halfFov)) * 1.3;
  const direction = camera.position.clone().sub(controls.target).normalize();
  if (!direction.length()) direction.set(1, 0.7, 1).normalize();
  controls.target.copy(center);
  camera.position.copy(center).addScaledVector(direction, distance);
  camera.near = Math.max(distance / 10000, 0.001);
  camera.far = Math.max(distance * 100, 1000);
  camera.updateProjectionMatrix();
  controls.update();
  draw();
}
function selectionBounds() {
  const box = new THREE.Box3();
  for (const mesh of selectedParts())
    box.union(new THREE.Box3().setFromObject(mesh));
  return box;
}
function updateAppearance() {
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const selected = selectedIds.has(mesh.userData.expressID);
    mesh.visible =
      (!isolated || selected) &&
      (!filterIds || filterIds.has(mesh.userData.expressID));
    const changes = visualDiff?.byId.get(mesh.userData.expressID);
    const change = changes?.has('new')
      ? 'new'
      : changes?.has('persisting')
        ? 'persisting'
        : changes?.has('resolved')
          ? 'resolved'
          : 'unchanged';
    mesh.material = selected
      ? highlight
      : visualDiff
        ? changeMaterials[change]
        : statusMaterials[validation(mesh.userData.expressID).status];
    mesh.renderOrder = selected ? 2 : 0;
  });
  draw();
}
function selectIssue(result, id, rule, focus = true) {
  let selection;
  try {
    selection = resolveSelection(api, model, result, id, rule);
    $('selection-feedback').textContent = '';
  } catch (error) {
    $('selection-feedback').textContent = error.message;
    return;
  }
  const { issue, line } = selection;
  selectedId = id;
  selectedIds = propertyReader.geometryIds(id);
  explorer?.select(id);
  modelTable?.select(id);
  $('element-id').value = id;
  const version = ++selectionVersion;
  $('properties-content').textContent = 'Reading element properties…';
  yieldFrame()
    .then(() => {
      if (version !== selectionVersion || closed) return;
      try {
        renderProperties(
          $('properties-content'),
          propertyReader.get(id),
          validation(id),
          (finding) => selectIssue(result, id, finding.ruleId)
        );
      } catch (error) {
        $('properties-content').textContent =
          'Properties unavailable: ' + error.message;
      }
    })
    .catch(() => {});
  if (issue) {
    $('issue-select').value = `${id}|${issue.ruleId || 'material'}`;
    $('finding-rule').textContent = issue.ruleLabel || 'Named material';
    $('finding-description').textContent = issue.description;
    $('element-name').textContent = issue.element;
    $('express-id').textContent = `#${id}`;
    $('global-id').textContent = issue.globalId || 'Not provided';
    showReview(result, issue);
    $('bcf-feedback').textContent = '';
    $('export-bcf').disabled = false;
    $('capture-bcf').disabled = !selectedParts().length;
    $('capture-bcf').onclick = async () => {
      const button = $('capture-bcf');
      button.disabled = true;
      try {
        draw();
        const blob = await new Promise((resolve) =>
          renderer.domElement.toBlob(resolve, 'image/png')
        );
        if (!blob) throw new Error('Snapshot could not be captured.');
        await saveSnapshot(result, issue, blob);
        $('bcf-feedback').textContent =
          'Snapshot saved for this finding. Capture again to replace it.';
      } catch (e) {
        $('bcf-feedback').textContent = 'Snapshot not saved: ' + e.message;
      } finally {
        if (version === selectionVersion) button.disabled = false;
      }
    };
    $('export-bcf').onclick = async () => {
      const button = $('export-bcf');
      button.disabled = true;
      try {
        $('bcf-feedback').textContent = await exportBCF({
          ...result,
          issues: [issue],
        });
        window.dispatchEvent(new Event('bcf-exported'));
      } catch (e) {
        $('bcf-feedback').textContent = 'BCF export failed: ' + e.message;
      } finally {
        button.disabled = false;
      }
    };
  } else {
    $('issue-select').value = '';
    $('finding-rule').textContent = validation(id).status;
    $('finding-description').textContent =
      validation(id).status === 'Passed'
        ? 'This element passes the selected information checks.'
        : 'No checks were recorded for this element.';
    $('element-name').textContent = line.Name?.value || 'Unnamed element';
    $('express-id').textContent = '#' + id;
    $('global-id').textContent = line.GlobalId?.value || 'Not provided';
    showReview(result, null);
    $('capture-bcf').disabled = true;
    $('export-bcf').disabled = true;
    $('capture-bcf').onclick = null;
    $('export-bcf').onclick = null;
    $('bcf-feedback').textContent =
      'Select a validation finding to add a review or export BCF.';
  }
  const available = selectedParts().length > 0;
  $('part-note').textContent =
    selectedIds.size > 1
      ? 'The highlight includes the parts linked to this element by IFC decomposition relationships.'
      : '';
  if (!available) isolated = false;
  $('isolate').setAttribute('aria-pressed', String(isolated));
  $('focus').disabled = !available;
  $('isolate').disabled = !available;
  updateAppearance();
  renderer.domElement.setAttribute(
    'aria-label',
    available
      ? `IFC model: element #${selectedId} selected in orange`
      : `Element #${selectedId} has no renderable geometry`
  );
  if (available) {
    message('');
    if (focus) fit(selectionBounds());
  } else {
    message(
      'This element has no renderable geometry. Its properties remain available.'
    );
    fit(new THREE.Box3().setFromObject(group));
  }
  params.set('id', String(id));
  if (issue) params.set('rule', issue.ruleId || 'material');
  else params.delete('rule');
  params.delete('baseline');
  history.replaceState(null, '', `?${params}`);
}
function dispose() {
  closed = true;
  selectionVersion++;
  observer?.disconnect();
  controls?.dispose();
  explorer?.dispose();
  modelTable?.dispose();
  reviewBackup?.dispose();
  savedViews?.dispose();
  cutGuides?.dispose();
  measurementTool?.dispose();
  propertyReader?.clear();
  propertyReader = undefined;
  if (model !== undefined && model >= 0) {
    api.CloseModel(model);
    model = undefined;
  }
  group?.traverse((mesh) => {
    if (mesh.isMesh) mesh.geometry.dispose();
  });
  group?.clear();
  scene?.clear();
  api = undefined;
  contextMaterial.dispose();
  highlight.dispose();
  Object.values(statusMaterials).forEach((material) => material.dispose());
  Object.values(changeMaterials).forEach((material) => material.dispose());
  renderer?.dispose();
  renderer = undefined;
  parts.clear();
}
async function start() {
  const analysisId = params.get('analysis');
  if (!analysisId)
    throw new Error(
      'Open this view using a View in 3D button after analysing an IFC.'
    );
  const saved = await readModel(analysisId, params.get('demo') === '1');
  if (closed) return;
  if (!saved)
    throw new Error(
      'This analysis is no longer stored on this device. Analyse the IFC again, then use View in 3D.'
    );
  const { bytes, result } = saved;
  if (!bytes || bytes.byteLength > VIEWER_LIMIT)
    throw new Error('3D inspection requires a saved IFC up to 50 MiB.');
  validation = createValidationIndex(result);
  $('file-name').textContent = result.fileName;
  $('viewer-pdf').onclick = () => {
    try {
      openReviewReport(result);
    } catch (error) {
      alert('Report could not be opened: ' + error.message);
    }
  };
  for (const issue of result.issues) {
    const option = document.createElement('option');
    option.value = `${issue.id}|${issue.ruleId || 'material'}`;
    option.textContent = `#${issue.id} — ${issue.ruleLabel || 'Named material'}`;
    $('issue-select').append(option);
  }
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0xf0f2f8);
  viewport.append(renderer.domElement);
  renderer.domElement.setAttribute(
    'aria-label',
    'IFC model with selected wall highlighted in orange'
  );
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(45, 1, 0.01, 10000);
  camera.position.set(12, 9, 12);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.addEventListener('change', draw);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x7c849d, 0.7));
  const light = new THREE.DirectionalLight(0xffffff, 0.45);
  light.position.set(10, 30, 20);
  scene.add(light);
  group = new THREE.Group();
  scene.add(group);
  observer = new ResizeObserver(() => {
    const w = viewport.clientWidth,
      h = viewport.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    draw();
  });
  observer.observe(viewport);
  message('Building 3D geometry… Large models may take a moment.');
  await new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  );
  api = new IFC.IfcAPI();
  api.SetWasmPath(new URL('./vendor/', import.meta.url).href, true);
  await api.Init();
  if (closed) return;
  {
    model = api.OpenModel(bytes, { COORDINATE_TO_ORIGIN: true });
    if (model < 0)
      throw new Error('The IFC could not be opened for 3D review.');
    for (const issue of result.issues) verifyIssue(api, model, issue);
    for (const element of result.elements || [])
      verifyIssue(api, model, element);
    message('Indexing IFC relationships…');
    propertyReader = await createPropertyReader(api, model, IFC, yieldFrame);
    if (closed) return;
    message('Building 3D geometry…');
    await yieldFrame();
    extractGeometry(api, model, (part) => {
      const geo = new THREE.BufferGeometry();
      const buffer = new THREE.InterleavedBuffer(part.vertices, 6);
      geo.setAttribute(
        'position',
        new THREE.InterleavedBufferAttribute(buffer, 3, 0)
      );
      geo.setAttribute(
        'normal',
        new THREE.InterleavedBufferAttribute(buffer, 3, 3)
      );
      geo.setIndex(new THREE.BufferAttribute(part.indices, 1));
      const mesh = new THREE.Mesh(geo, contextMaterial);
      mesh.applyMatrix4(new THREE.Matrix4().fromArray(part.transform));
      mesh.userData.expressID = part.expressID;
      group.add(mesh);
      if (!parts.has(part.expressID)) parts.set(part.expressID, []);
      parts.get(part.expressID).push(mesh);
    });
  }
  if (group.children.length) {
    const center = new THREE.Box3()
      .setFromObject(group)
      .getCenter(new THREE.Vector3());
    group.position.sub(center);
    group.updateMatrixWorld(true);
  }
  message('Indexing model navigation…');
  const catalog = await buildModelCatalog(api, model, IFC, yieldFrame);
  const cutBounds = new THREE.Box3().setFromObject(group);
  cutGuides = createCutGuides(cutBounds);
  sectionCuts = mountSectionCuts(
    $('section-cuts'),
    cutBounds.isEmpty()
      ? null
      : { min: cutBounds.min.toArray(), max: cutBounds.max.toArray() },
    (planes, state) => {
      activeCutPlanes = planes;
      cutGuides.update(state);
      renderer.clippingPlanes = planes.map(
        (p) => new THREE.Plane(new THREE.Vector3(...p.normal), p.constant)
      );
      draw();
    }
  );
  $('toggle-cuts').disabled = cutBounds.isEmpty();
  const toggleCuts = (open) => {
    if (open) measurementTool?.close();
    $('section-cuts').hidden = !open;
    $('toggle-cuts').setAttribute('aria-expanded', String(open));
    draw();
  };
  $('toggle-cuts').onclick = () => toggleCuts($('section-cuts').hidden);
  $('close-cuts').onclick = () => {
    toggleCuts(false);
    $('toggle-cuts').focus();
  };
  $('section-cuts').onkeydown = (event) => {
    if (event.key === 'Escape') {
      toggleCuts(false);
      $('toggle-cuts').focus();
    }
  };
  measurementTool = mountMeasurementTool($('measurement-panel'), {
    bytes,
    camera,
    viewport,
    draw,
    toggleButton: $('toggle-measure'),
    supported:
      !cutBounds.isEmpty() && supportsMeasurementUnits(api, model, IFC),
    visible: (p, id) =>
      pointSurvivesCuts(p, activeCutPlanes) &&
      (!id || (parts.get(id) || []).some((mesh) => mesh.visible)),
  });
  $('toggle-measure').disabled = cutBounds.isEmpty();
  const toggleMeasure = $('toggle-measure').onclick;
  $('toggle-measure').onclick = () => {
    toggleCuts(false);
    toggleMeasure();
  };
  reviewBackup = mountReviewBackup($('review-backup'), result, bytes, () => {
    if (selectedId)
      selectIssue(
        result,
        selectedId,
        $('issue-select').value.split('|')[1],
        false
      );
  });
  modelTable = mountModelTable($('model-table'), {
    select: (id) => selectIssue(result, id),
    reader: propertyReader,
    validation,
    result,
    catalog,
  });
  explorer = mountExplorer($('model-explorer'), catalog, result, validation, {
    onMatches: (matches, filters) => modelTable.update(matches, filters),
    select: (id) => selectIssue(result, id),
    focus: (ids) => {
      isolated = false;
      $('isolate').setAttribute('aria-pressed', 'false');
      updateAppearance();
      fitIds(ids);
    },
    show: (ids, diff) => {
      filterIds = ids;
      visualDiff = diff;
      updateAppearance();
      $('comparison-legend').hidden = !diff;
      $('validation-legend').hidden = !!diff;
    },
  });
  $('fit').disabled = !group.children.length;
  $('issue-select').disabled = !result.issues.length;
  $('reset-view').disabled = false;
  $('element-id').disabled = false;
  $('inspect-form').querySelector('button').disabled = false;
  $('focus').onclick = () => fit(selectionBounds());
  $('fit').onclick = () => {
    isolated = false;
    $('isolate').setAttribute('aria-pressed', 'false');
    updateAppearance();
    fit(new THREE.Box3().setFromObject(group));
  };
  $('isolate').onclick = () => {
    isolated = !isolated;
    $('isolate').setAttribute('aria-pressed', String(isolated));
    updateAppearance();
  };
  $('context').onchange = () => {
    for (const material of [
      ...Object.values(statusMaterials),
      ...Object.values(changeMaterials),
    ]) {
      material.opacity = $('context').checked ? 0.25 : 1;
      material.transparent = $('context').checked;
      material.depthWrite = !$('context').checked;
      material.needsUpdate = true;
    }
    draw();
  };
  $('context').checked = false;
  $('issue-select').onchange = () => {
    if (!$('issue-select').value) return;
    const [id, rule] = $('issue-select').value.split('|');
    selectIssue(result, Number(id), rule);
  };
  $('inspect-form').onsubmit = (event) => {
    event.preventDefault();
    selectIssue(result, Number($('element-id').value));
  };
  const reset = () => {
    measurementTool?.reset();
    sectionCuts?.reset();
    selectionVersion++;
    selectedId = undefined;
    selectedIds.clear();
    explorer?.resetAll();
    modelTable?.select(undefined);
    isolated = false;
    $('isolate').setAttribute('aria-pressed', 'false');
    $('isolate').disabled = true;
    $('focus').disabled = true;
    $('issue-select').value = '';
    $('element-id').value = '';
    $('selection-feedback').textContent = '';
    $('element-name').textContent = 'Select an element';
    $('express-id').textContent = '—';
    $('global-id').textContent = '—';
    $('finding-rule').textContent = 'Model inspection';
    $('finding-description').textContent =
      'Click an element in the model or enter its Express ID.';
    $('part-note').textContent = '';
    showReview(result, null);
    $('capture-bcf').disabled = true;
    $('export-bcf').disabled = true;
    $('bcf-feedback').textContent = '';
    renderer.domElement.setAttribute(
      'aria-label',
      'IFC model — click an element to inspect'
    );
    $('properties-content').textContent =
      'Select an element to inspect its data.';
    $('context').checked = false;
    $('context').onchange();
    updateAppearance();
    controls.target.set(0, 0, 0);
    camera.position.set(12, 9, 12);
    fit(new THREE.Box3().setFromObject(group));
    message(
      group.children.length
        ? ''
        : 'This model has no renderable geometry. Enter an element Express ID to inspect its properties.'
    );
    params.delete('id');
    params.delete('rule');
    history.replaceState(null, '', '?' + params);
  };
  $('reset-view').onclick = reset;
  $('toggle-properties').onclick = () => {
    const panel = $('properties-panel');
    panel.hidden = !panel.hidden;
    $('toggle-properties').setAttribute('aria-expanded', String(!panel.hidden));
    document
      .querySelector('.review-layout')
      .classList.toggle('properties-collapsed', panel.hidden);
  };
  let pointerStart,
    pointerMoved = false;
  const activePointers = new Set();
  const pickAt = (event) => {
    const rect = renderer.domElement.getBoundingClientRect();
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(
      new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      ),
      camera
    );
    return raycaster
      .intersectObjects(
        group.children.filter((mesh) => mesh.visible),
        false
      )
      .find((hit) => pointSurvivesCuts(hit.point.toArray(), activeCutPlanes));
  };
  let hoverScheduled = false,
    hoverEvent;
  renderer.domElement.addEventListener('pointerdown', (event) => {
    activePointers.add(event.pointerId);
    pointerMoved = activePointers.size > 1;
    pointerStart = {
      button: event.button,
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
    };
  });
  renderer.domElement.addEventListener('pointermove', (event) => {
    if (measurementTool?.active && !pointerStart) {
      hoverEvent = { clientX: event.clientX, clientY: event.clientY };
      if (!hoverScheduled) {
        hoverScheduled = true;
        requestAnimationFrame(() => {
          hoverScheduled = false;
          if (!closed && measurementTool?.active)
            measurementTool.move(pickAt(hoverEvent), hoverEvent);
        });
      }
    }
    if (
      pointerStart &&
      Math.hypot(
        event.clientX - pointerStart.clientX,
        event.clientY - pointerStart.clientY
      ) > 5
    )
      pointerMoved = true;
  });
  renderer.domElement.addEventListener('pointercancel', (event) => {
    activePointers.delete(event.pointerId);
    pointerStart = null;
  });
  renderer.domElement.addEventListener('pointerup', (event) => {
    activePointers.delete(event.pointerId);
    if (pointerMoved || !isSelectionClick(pointerStart, event)) {
      pointerStart = null;
      return;
    }
    pointerStart = null;
    if (measurementTool?.active) {
      measurementTool.pick(pickAt(event), event);
      return;
    }
    const rect = renderer.domElement.getBoundingClientRect();
    const point = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      (-(event.clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(point, camera);
    const hit = raycaster
      .intersectObjects(
        group.children.filter((mesh) => mesh.visible),
        false
      )
      .find((hit) => pointSurvivesCuts(hit.point.toArray(), activeCutPlanes));
    if (hit)
      selectIssue(result, hit.object.userData.expressID, undefined, false);
  });
  savedViews = mountSavedViews($('saved-views'), {
    bytes,
    result,
    capture(kind) {
      const filters = explorer.capture();
      explorer.validateState(filters);
      if (kind === 'filters') return { filters };
      return {
        filters,
        cuts: sectionCuts.capture(),
        camera: {
          position: camera.position.toArray(),
          target: controls.target.toArray(),
          up: camera.up.toArray(),
          near: camera.near,
          far: camera.far,
          fov: camera.fov,
          zoom: camera.zoom,
        },
        selection: selectedId
          ? {
              id: selectedId,
              globalId: catalog.records.get(selectedId)?.globalId || '',
              rule: $('issue-select').value.split('|')[1] || '',
            }
          : null,
        isolated,
        transparent: $('context').checked,
        propertiesOpen: !$('properties-panel').hidden,
      };
    },
    restore(state, kind) {
      // Check dependencies before changing anything in the workspace.
      explorer.validateState(state.filters);
      if (kind === 'filters') {
        explorer.restore(state.filters);
        return;
      }
      if (state.selection) {
        const record = catalog.records.get(state.selection.id);
        if (!record || record.globalId !== state.selection.globalId)
          throw new Error('The saved element does not match this model.');
        resolveSelection(
          api,
          model,
          result,
          state.selection.id,
          state.selection.rule || undefined
        );
      }
      reset();
      if (state.selection)
        selectIssue(
          result,
          state.selection.id,
          state.selection.rule || undefined,
          false
        );
      // Restore filters after selection, which can otherwise clear a spatial filter.
      explorer.restore(state.filters);
      sectionCuts.restore(state.cuts || defaultCuts());
      isolated = state.isolated && selectedParts().length > 0;
      $('isolate').setAttribute('aria-pressed', String(isolated));
      $('context').checked = state.transparent;
      $('context').onchange();
      if (!$('properties-panel').hidden !== state.propertiesOpen)
        $('toggle-properties').click();
      camera.position.fromArray(state.camera.position);
      camera.up.fromArray(state.camera.up);
      controls.target.fromArray(state.camera.target);
      camera.near = state.camera.near;
      camera.far = state.camera.far;
      camera.fov = state.camera.fov;
      camera.zoom = state.camera.zoom;
      camera.updateProjectionMatrix();
      controls.update();
      updateAppearance();
    },
  });
  const requestedId = params.get('id'),
    requestedRule = params.get('rule'),
    requestedBaseline = params.get('baseline');
  reset();
  if (requestedId)
    selectIssue(result, Number(requestedId), requestedRule || undefined);
  if (requestedBaseline) explorer.compare(requestedBaseline);
  if (result.demo) viewerGuide();
}
window.addEventListener('pagehide', dispose, { once: true });
window.addEventListener('pageshow', (event) => {
  if (event.persisted && closed) location.reload();
});
start().catch((error) => {
  message(error.message || '3D review could not be loaded.');
  $('element-name').textContent = 'Review unavailable';
  dispose();
});
