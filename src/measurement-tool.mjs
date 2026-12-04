import * as THREE from './vendor/three.module.js';
import { modelFingerprint } from './review-backup.mjs';
import {
  distanceMetres,
  formatDistance,
  listMeasurements,
  saveMeasurement,
  deleteMeasurement,
} from './measurements.mjs';
import { createMeasurementSnap } from './measurement-snap.mjs';
export function mountMeasurementTool(
  root,
  { bytes, supported, camera, viewport, visible, draw, toggleButton }
) {
  const scene = new THREE.Scene(),
    snapper = createMeasurementSnap();
  let active = false,
    points = [],
    saved = [],
    scope,
    disposed = false,
    hover = null,
    annotations = [],
    hoverMarker;
  root.innerHTML = `<div class="cut-heading"><strong>Measure distance</strong><button class="button" id="close-measure" aria-label="Close measurement controls">×</button></div><div class="cut-body">
    <p>Click two points on visible geometry. Drag to orbit. Snapping uses vertices and physical mesh edges on the pointed face, not triangle diagonals.</p>
    <label><input id="measure-snap" type="checkbox" checked> Snap to vertices / edges</label>
    <label>Display unit <select id="measure-unit"><option value="m">Metres (m)</option><option value="mm">Millimetres (mm)</option></select></label>
    <p id="measure-feedback" role="status" aria-live="polite"></p>
    <button class="button" id="new-measure">New measurement</button>
    <button class="button" id="save-measure" disabled>Save measurement</button>
    <button class="button" id="clear-measure" disabled>Clear current</button>
    <label><input id="show-measures" type="checkbox" checked> Show saved measurements</label>
    <div id="saved-measures"></div>
    <p>Based on rendered IFC geometry. Saved on this browser for this exact IFC; not included in review backups. These are review measurements, not certified survey dimensions.</p></div>`;
  const get = (id) => root.querySelector('#' + id),
    unit = () => get('measure-unit').value;
  const feedback = (text) => (get('measure-feedback').textContent = text);
  function disposeObjects() {
    scene.traverse((o) => {
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.material?.dispose();
    });
    scene.clear();
    annotations = [];
    hoverMarker = null;
  }
  function marker(p, color, id) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 10, 8),
      new THREE.MeshBasicMaterial({
        color,
        depthTest: false,
        depthWrite: false,
      })
    );
    mesh.position.fromArray(p);
    scene.add(mesh);
    annotations.push({
      object: mesh,
      pixels: 5,
      points: [p],
      elementIds: [id],
    });
  }
  function annotation(pair, color) {
    const positions = pair.map((p) => p.position);
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(
        positions.map((p) => new THREE.Vector3(...p))
      ),
      new THREE.LineBasicMaterial({
        color,
        depthTest: false,
        depthWrite: false,
      })
    );
    scene.add(line);
    annotations.push({
      object: line,
      points: positions,
      elementIds: pair.map((p) => p.elementId),
    });
    positions.forEach((p, i) => marker(p, color, pair[i].elementId));
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 512, 96);
    ctx.strokeStyle = '#6659d5';
    ctx.lineWidth = 5;
    ctx.strokeRect(2, 2, 508, 92);
    ctx.fillStyle = '#30244c';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(formatDistance(distanceMetres(...positions), unit()), 256, 60);
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(canvas),
        depthTest: false,
        depthWrite: false,
      })
    );
    sprite.position
      .fromArray(positions[0])
      .lerp(new THREE.Vector3(...positions[1]), 0.5);
    sprite.center.set(0.5, -0.5);
    scene.add(sprite);
    annotations.push({
      object: sprite,
      pixels: 30,
      ratio: 512 / 96,
      points: positions,
      elementIds: pair.map((p) => p.elementId),
    });
  }
  function rebuild() {
    disposeObjects();
    if (get('show-measures').checked)
      for (const item of saved) annotation(item.points, 0x297caa);
    if (points.length === 2) annotation(points, 0x9a4ac7);
    else if (points.length)
      marker(points[0].position, 0x9a4ac7, points[0].elementId);
    hoverMarker = new THREE.Mesh(
      new THREE.SphereGeometry(1, 10, 8),
      new THREE.MeshBasicMaterial({
        color: 0xee9634,
        depthTest: false,
        depthWrite: false,
      })
    );
    hoverMarker.visible = false;
    scene.add(hoverMarker);
    get('clear-measure').disabled = !points.length;
    get('save-measure').disabled = points.length !== 2 || !scope;
    draw();
  }
  function renderSaved() {
    const list = get('saved-measures');
    list.replaceChildren();
    saved.forEach((item, index) => {
      const row = document.createElement('div');
      row.className = 'measure-item';
      const text = document.createElement('span');
      text.textContent = `${index + 1}. ${formatDistance(distanceMetres(...item.points.map((p) => p.position)), unit())}`;
      const remove = document.createElement('button');
      remove.className = 'button';
      remove.textContent = 'Delete';
      remove.setAttribute('aria-label', `Delete measurement ${index + 1}`);
      remove.onclick = () => {
        try {
          deleteMeasurement(scope, item.id);
          saved = listMeasurements(scope);
          renderSaved();
          rebuild();
          feedback('Saved measurement deleted.');
        } catch (e) {
          feedback(e.message);
        }
      };
      row.append(text, remove);
      list.append(row);
    });
  }
  function open(value) {
    active = value && supported;
    root.hidden = !value;
    toggleButton.setAttribute('aria-expanded', String(value));
    hover = null;
    if (value)
      feedback(
        !supported
          ? 'Measurement requires verified SI length units (metres or a metric prefix) in the IFC.'
          : points.length === 2
            ? 'Measurement complete. Save it or choose New measurement.'
            : points.length === 1
              ? 'Click the second point.'
              : 'Click the first point.'
      );
    rebuild();
  }
  toggleButton.onclick = () => open(root.hidden);
  get('close-measure').onclick = () => {
    open(false);
    toggleButton.focus();
  };
  root.onkeydown = (e) => {
    if (e.key === 'Escape') {
      points = [];
      open(false);
      toggleButton.focus();
    }
  };
  get('new-measure').onclick = () => {
    points = [];
    hover = null;
    feedback('Click the first point.');
    rebuild();
  };
  get('clear-measure').onclick = get('new-measure').onclick;
  get('save-measure').onclick = () => {
    try {
      saveMeasurement(scope, points);
      saved = listMeasurements(scope);
      points = [];
      hover = null;
      renderSaved();
      rebuild();
      feedback(
        'Measurement saved on this device. Click the first point for a new measurement.'
      );
    } catch (e) {
      feedback(e.message);
    }
  };
  get('measure-unit').onchange = () => {
    renderSaved();
    rebuild();
    if (points.length === 2)
      feedback(
        `Distance: ${formatDistance(distanceMetres(...points.map((p) => p.position)), unit())}`
      );
  };
  get('show-measures').onchange = rebuild;
  modelFingerprint(bytes)
    .then((value) => {
      if (disposed) return;
      scope = value;
      saved = listMeasurements(scope);
      renderSaved();
      rebuild();
    })
    .catch((e) => {
      if (!disposed) feedback('Saved measurements unavailable: ' + e.message);
    });
  get('new-measure').disabled = !supported;
  const choose = (hit, event) =>
    snapper.pick(
      hit,
      camera,
      viewport.getBoundingClientRect(),
      { x: event.clientX, y: event.clientY },
      get('measure-snap').checked,
      (p) => visible(p)
    );
  return {
    scene,
    get active() {
      return active;
    },
    close() {
      open(false);
    },
    pick(hit, event) {
      if (!active) return false;
      if (points.length === 2) {
        feedback('Save or clear this measurement before choosing new points.');
        return true;
      }
      const point = choose(hit, event);
      if (!point) {
        feedback('Click a visible surface of the model.');
        return true;
      }
      if (
        points.length &&
        distanceMetres(points[0].position, point.position) < 1e-8
      ) {
        feedback('Choose a different second point.');
        return true;
      }
      points.push(point);
      hover = null;
      feedback(
        points.length === 1
          ? `First point: ${point.snap}. Click the second point.`
          : `Distance: ${formatDistance(distanceMetres(...points.map((p) => p.position)), unit())} · ${points.map((p) => p.snap).join(' → ')}`
      );
      rebuild();
      return true;
    },
    move(hit, event) {
      if (!active || points.length === 2) return;
      hover = choose(hit, event);
      draw();
    },
    reset() {
      points = [];
      hover = null;
      active = false;
      root.hidden = true;
      toggleButton.setAttribute('aria-expanded', 'false');
      rebuild();
    },
    update() {
      if (hoverMarker) {
        hoverMarker.visible = !!hover && active && points.length < 2;
        if (hoverMarker.visible) {
          hoverMarker.position.fromArray(hover.position);
          const s =
            (2 *
              camera.position.distanceTo(hoverMarker.position) *
              Math.tan((camera.fov * Math.PI) / 360) *
              5) /
            Math.max(viewport.clientHeight, 1);
          hoverMarker.scale.setScalar(s);
        }
      }
      for (const entry of annotations) {
        entry.object.visible = entry.points.every((p, i) =>
          visible(p, entry.elementIds?.[i])
        );
        if (entry.pixels) {
          const size =
            (2 *
              camera.position.distanceTo(entry.object.position) *
              Math.tan((camera.fov * Math.PI) / 360) *
              entry.pixels) /
            Math.max(viewport.clientHeight, 1);
          entry.object.scale.set(size * (entry.ratio || 1), size, size);
        }
      }
    },
    dispose() {
      disposed = true;
      snapper.clear();
      disposeObjects();
    },
  };
}
