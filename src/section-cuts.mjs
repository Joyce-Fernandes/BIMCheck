export const cutAxes = ['x', 'y', 'z'];
export function defaultCuts() {
  return Object.fromEntries(
    cutAxes.map((axis) => [
      axis,
      { enabled: false, position: 50, inverted: false },
    ])
  );
}
export function validateCuts(state) {
  if (
    !state ||
    cutAxes.some((axis) => {
      const cut = state[axis];
      return (
        !cut ||
        typeof cut.enabled !== 'boolean' ||
        typeof cut.inverted !== 'boolean' ||
        !Number.isFinite(cut.position) ||
        cut.position < 0 ||
        cut.position > 100
      );
    })
  )
    throw new Error('Invalid section cut settings.');
}
export function cutPlanes(state, bounds) {
  validateCuts(state);
  if (!bounds || ![...bounds.min, ...bounds.max].every(Number.isFinite))
    return [];
  return cutAxes.flatMap((axis, i) => {
    const cut = state[axis];
    if (!cut.enabled || bounds.max[i] - bounds.min[i] <= 1e-9) return [];
    const normal = [0, 0, 0];
    normal[i] = cut.inverted ? -1 : 1;
    const offset =
      bounds.min[i] + ((bounds.max[i] - bounds.min[i]) * cut.position) / 100;
    return [{ normal, constant: -normal[i] * offset }];
  });
}
export function pointSurvivesCuts(point, planes) {
  return planes.every(
    (plane) =>
      plane.normal.reduce((sum, n, i) => sum + n * point[i], plane.constant) >=
      -1e-7
  );
}
export function mountSectionCuts(root, bounds, changed) {
  let state = defaultCuts();
  const valid = bounds && [...bounds.min, ...bounds.max].every(Number.isFinite);
  root.innerHTML = `<div class="cut-heading"><strong>Section cut</strong><button class="button" id="close-cuts" aria-label="Close section cut controls">×</button></div><div class="cut-body">
    <p>Enable a direction and move its slider. Coloured planes show the cut locations in the model.</p>
    <div class="cut-controls"></div><button class="button" id="reset-cuts">Remove all cuts</button>
    <p id="cut-status" role="status" aria-live="polite"></p></div>`;
  const controls = {};
  for (const [i, axis] of cutAxes.entries()) {
    const row = document.createElement('div');
    row.className = 'cut-row';
    const title = { x: 'Side', y: 'Horizontal', z: 'Front' }[axis];
    row.dataset.axis = axis;
    row.innerHTML = `<label><input type="checkbox" id="cut-${axis}"> ${title} <small>(${axis.toUpperCase()})</small></label>
      <label for="cut-position-${axis}">Position <output id="cut-value-${axis}">50%</output></label>
      <input id="cut-position-${axis}" aria-label="${axis.toUpperCase()} cut position" type="range" min="0" max="100" step="0.1" value="50">
      <label><input type="checkbox" id="cut-invert-${axis}"> Reverse side</label>`;
    root.querySelector('.cut-controls').append(row);
    const enabled = row.querySelector(`#cut-${axis}`),
      position = row.querySelector('input[type="range"]'),
      invert = row.querySelector(`#cut-invert-${axis}`);
    const available = !!valid && bounds.max[i] - bounds.min[i] > 1e-9;
    controls[axis] = { enabled, position, invert, available };
    enabled.disabled = !available;
    enabled.onchange = () => {
      state[axis].enabled = enabled.checked;
      render();
    };
    position.oninput = () => {
      state[axis].position = Number(position.value);
      render();
    };
    invert.onchange = () => {
      state[axis].inverted = invert.checked;
      render();
    };
  }
  function render() {
    for (const axis of cutAxes) {
      const { enabled, position, invert, available } = controls[axis];
      enabled.checked = state[axis].enabled;
      position.value = state[axis].position;
      invert.checked = state[axis].inverted;
      position.disabled = invert.disabled = !available || !state[axis].enabled;
      root.querySelector(`#cut-value-${axis}`).textContent =
        `${state[axis].position}%`;
    }
    const planes = cutPlanes(state, bounds);
    root.querySelector('#cut-status').textContent = !valid
      ? 'No renderable geometry available for section cuts.'
      : planes.length
        ? `${planes.length} active cuts. Save a view to keep them. Closing this panel hides the guides, not the cuts.`
        : 'No cuts. Directions follow the model axes; positions are relative, not measurements.';
    root.querySelector('#reset-cuts').disabled = !planes.length;
    changed(planes, structuredClone(state));
  }
  const reset = () => {
    state = defaultCuts();
    render();
  };
  root.querySelector('#reset-cuts').onclick = reset;
  render();
  return {
    capture: () => structuredClone(state),
    reset,
    restore(value) {
      validateCuts(value);
      state = structuredClone(value);
      render();
    },
  };
}
