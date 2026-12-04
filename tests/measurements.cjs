const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  IFC = require('web-ifc');
let measurements;
const points = [
  { position: [0, 0, 0], elementId: 2, snap: 'vertex' },
  { position: [3, 4, 0], elementId: 2, snap: 'edge' },
];
test.before(async () => {
  measurements = await import('../src/measurements.mjs');
});
test('distance is three-dimensional and display conversion does not change stored points', () => {
  assert.equal(measurements.distanceMetres([0, 0, 0], [3, 4, 12]), 13);
  assert.equal(measurements.formatDistance(5, 'm'), '5 m');
  assert.equal(measurements.formatDistance(5, 'mm'), '5,000 mm');
});
test('saved measurements round-trip per IFC and handle invalid data, limits and storage failure', () => {
  const map = new Map(),
    storage = {
      getItem: (k) => map.get(k) || null,
      setItem: (k, v) => map.set(k, v),
    };
  const item = measurements.saveMeasurement('model', points, storage);
  assert.deepEqual(
    measurements.listMeasurements('model', storage)[0].points,
    points
  );
  assert.deepEqual(measurements.listMeasurements('other', storage), []);
  measurements.deleteMeasurement('other', item.id, storage);
  assert.equal(measurements.listMeasurements('model', storage).length, 1);
  measurements.deleteMeasurement('model', item.id, storage);
  assert.equal(measurements.listMeasurements('model', storage).length, 0);
  assert.throws(
    () => measurements.validateMeasurement({ points: [points[0], points[0]] }),
    /different/
  );
  assert.throws(
    () =>
      measurements.validateMeasurement({
        points: [{ ...points[0], position: [NaN, 0, 0] }, points[1]],
      }),
    /Invalid/
  );
  for (let i = 0; i < 30; i++)
    measurements.saveMeasurement('model', points, storage);
  assert.throws(
    () => measurements.saveMeasurement('model', points, storage),
    /limit/
  );
  assert.throws(
    () =>
      measurements.saveMeasurement('model', points, {
        getItem: () => null,
        setItem() {
          throw Error('quota');
        },
      }),
    /quota/
  );
});
test('actual web-ifc transformed geometry is in metres for both metre and millimetre projects', async () => {
  const api = new IFC.IfcAPI();
  await api.Init();
  const { extractGeometry } = await import('../src/ifc-geometry.mjs');
  const original = fs.readFileSync('src/examples/geometry_review.ifc', 'utf8');
  for (const [prefix, width] of [
    ['$', 5],
    ['.MILLI.', 0.005],
  ]) {
    const m = api.OpenModel(
      new Uint8Array(
        Buffer.from(original.replace('LENGTHUNIT.,$', 'LENGTHUNIT.,' + prefix))
      ),
      { COORDINATE_TO_ORIGIN: true }
    );
    try {
      assert(measurements.supportsMeasurementUnits(api, m, IFC));
      let min = Infinity,
        max = -Infinity;
      extractGeometry(api, m, (p) => {
        if (p.expressID !== 2) return;
        for (let i = 0; i < p.vertices.length; i += 6) {
          const v = p.vertices,
            t = p.transform,
            x = t[0] * v[i] + t[4] * v[i + 1] + t[8] * v[i + 2] + t[12];
          min = Math.min(min, x);
          max = Math.max(max, x);
        }
      });
      assert(Math.abs(max - min - width) < 1e-6);
    } finally {
      api.CloseModel(m);
    }
  }
  const m = api.OpenModel(
    new Uint8Array(
      Buffer.from(
        original
          .replace('( #12 )', '()')
          .replace('IFCUNITASSIGNMENT((#12))', 'IFCUNITASSIGNMENT(())')
      )
    )
  );
  try {
    assert.equal(measurements.supportsMeasurementUnits(api, m, IFC), false);
  } finally {
    api.CloseModel(m);
  }
});
