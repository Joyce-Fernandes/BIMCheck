import { modelFingerprint, reviewConfiguration } from './review-backup.mjs';
import { validateCuts } from './section-cuts.mjs';
const KEY = 'bimcheck_saved_views_v1';
export async function viewScope(bytes, result) {
  return (
    (await modelFingerprint(bytes)) +
    ':' +
    (await modelFingerprint(
      new TextEncoder().encode(JSON.stringify(reviewConfiguration(result)))
    ))
  );
}
export function validateViewState(state, kind) {
  if (!state || !['view', 'filters'].includes(kind))
    throw new Error('Unsupported saved view.');
  const f = state.filters;
  if (
    !f ||
    ['query', 'entity', 'status', 'rule', 'change', 'baseline'].some(
      (k) => typeof f[k] !== 'string' || f[k].length > 500
    ) ||
    typeof f.only !== 'boolean' ||
    (f.branchRoot !== null &&
      (!Number.isSafeInteger(f.branchRoot) || f.branchRoot < 1))
  )
    throw new Error('Invalid saved filters.');
  if (kind === 'filters') return;
  if (state.cuts !== undefined) validateCuts(state.cuts);
  const vector = (v) =>
    Array.isArray(v) &&
    v.length === 3 &&
    v.every((n) => Number.isFinite(n) && Math.abs(n) <= 1e12);
  const c = state.camera;
  if (
    !c ||
    !vector(c.position) ||
    !vector(c.target) ||
    !vector(c.up) ||
    Math.hypot(...c.up) < 0.001 ||
    Math.hypot(...c.position.map((n, i) => n - c.target[i])) < 1e-8 ||
    !Number.isFinite(c.near) ||
    c.near <= 0 ||
    !Number.isFinite(c.far) ||
    c.far <= c.near ||
    !Number.isFinite(c.fov) ||
    c.fov < 1 ||
    c.fov >= 179 ||
    !Number.isFinite(c.zoom) ||
    c.zoom <= 0 ||
    c.zoom > 1000
  )
    throw new Error('Invalid saved camera.');
  if (
    typeof state.isolated !== 'boolean' ||
    typeof state.transparent !== 'boolean' ||
    typeof state.propertiesOpen !== 'boolean' ||
    (state.selection !== null &&
      (!Number.isSafeInteger(state.selection?.id) ||
        state.selection.id < 1 ||
        typeof state.selection.globalId !== 'string' ||
        typeof state.selection.rule !== 'string')) ||
    (state.isolated && !state.selection)
  )
    throw new Error('Invalid saved selection or appearance.');
}
function read(storage) {
  const list = JSON.parse(storage.getItem(KEY) || '[]');
  if (!Array.isArray(list) || list.length > 100)
    throw new Error('Saved views could not be read.');
  for (const item of list) {
    if (
      !item ||
      typeof item.id !== 'string' ||
      typeof item.scope !== 'string' ||
      typeof item.name !== 'string' ||
      item.name.length > 80
    )
      throw new Error('Invalid saved view record.');
    validateViewState(item.state, item.kind);
  }
  return list;
}
export function listViews(scope, storage = localStorage) {
  return read(storage).filter((item) => item.scope === scope);
}
export function saveView(scope, name, kind, state, storage = localStorage) {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 80)
    throw new Error('Enter a view name (up to 80 characters).');
  validateViewState(state, kind);
  const list = read(storage);
  if (list.length >= 100 || list.filter((v) => v.scope === scope).length >= 20)
    throw new Error(
      'Saved view limit reached (20 for this model, 100 in this browser). Delete a view first.'
    );
  const item = {
    id: crypto.randomUUID(),
    scope,
    name: name.trim(),
    kind,
    state: structuredClone(state),
    savedAt: new Date().toISOString(),
  };
  storage.setItem(KEY, JSON.stringify([...list, item]));
  return item;
}
export function deleteView(scope, id, storage = localStorage) {
  storage.setItem(
    KEY,
    JSON.stringify(
      read(storage).filter((v) => v.scope !== scope || v.id !== id)
    )
  );
}
