export const distanceMetres = (a, b) =>
  Math.hypot(...a.map((v, i) => v - b[i]));
export function formatDistance(metres, unit = 'm') {
  return `${(unit === 'mm' ? metres * 1000 : metres).toLocaleString('en-GB', { maximumFractionDigits: unit === 'mm' ? 1 : 3 })} ${unit}`;
}
// web-ifc geometry transforms already normalize SI length units to metres.
export function supportsMeasurementUnits(api, model, IFC) {
  try {
    return supportedSIUnits(api, model, IFC);
  } catch {
    return false;
  }
}
function supportedSIUnits(api, model, IFC) {
  const projects = api.GetLineIDsWithType(model, IFC.IFCPROJECT);
  if (!projects.size()) return false;
  const prefixes = new Set([
    undefined,
    null,
    '',
    'EXA',
    'PETA',
    'TERA',
    'GIGA',
    'MEGA',
    'KILO',
    'HECTO',
    'DECA',
    'DECI',
    'CENTI',
    'MILLI',
    'MICRO',
    'NANO',
    'PICO',
    'FEMTO',
    'ATTO',
  ]);
  let firstPrefix;
  for (let i = 0; i < projects.size(); i++) {
    const project = api.GetLine(model, projects.get(i));
    const assignment =
      project?.UnitsInContext &&
      api.GetLine(model, project.UnitsInContext.value);
    const units = (assignment?.Units || [])
      .map((r) => api.GetLine(model, r.value))
      .filter((u) => u?.UnitType?.value === 'LENGTHUNIT');
    if (
      units.length !== 1 ||
      units[0].type !== IFC.IFCSIUNIT ||
      units[0].Name?.value !== 'METRE' ||
      !prefixes.has(units[0].Prefix?.value)
    )
      return false;
    const prefix = units[0].Prefix?.value || '';
    if (i && prefix !== firstPrefix) return false;
    firstPrefix = prefix;
  }
  return true;
}
const KEY = 'bimcheck_measurements_v1';
export function validateMeasurement(value) {
  if (
    !value ||
    !Array.isArray(value.points) ||
    value.points.length !== 2 ||
    value.points.some(
      (p) =>
        !Array.isArray(p.position) ||
        p.position.length !== 3 ||
        p.position.some((v) => !Number.isFinite(v) || Math.abs(v) > 1e12) ||
        !Number.isSafeInteger(p.elementId) ||
        p.elementId < 1 ||
        !['vertex', 'edge', 'surface'].includes(p.snap)
    )
  )
    throw new Error('Invalid measurement points.');
  if (distanceMetres(...value.points.map((p) => p.position)) < 1e-8)
    throw new Error('Choose two different points.');
}
function read(storage) {
  const items = JSON.parse(storage.getItem(KEY) || '[]');
  if (!Array.isArray(items) || items.length > 200)
    throw new Error('Saved measurements could not be read.');
  for (const item of items) {
    validateMeasurement(item);
    if (typeof item.id !== 'string' || typeof item.scope !== 'string')
      throw new Error('Invalid saved measurement.');
  }
  return items;
}
export function listMeasurements(scope, storage = localStorage) {
  return read(storage).filter((item) => item.scope === scope);
}
export function saveMeasurement(scope, points, storage = localStorage) {
  validateMeasurement({ points });
  const all = read(storage);
  if (all.length >= 200 || all.filter((i) => i.scope === scope).length >= 30)
    throw new Error(
      'Measurement limit reached (30 per model, 200 in this browser). Delete a saved measurement first.'
    );
  const item = {
    id: crypto.randomUUID(),
    scope,
    points: structuredClone(points),
    savedAt: new Date().toISOString(),
  };
  storage.setItem(KEY, JSON.stringify([...all, item]));
  return item;
}
export function deleteMeasurement(scope, id, storage = localStorage) {
  storage.setItem(
    KEY,
    JSON.stringify(
      read(storage).filter((item) => item.scope !== scope || item.id !== id)
    )
  );
}
