import * as THREE from './vendor/three.module.js';
const pointKey = (v) => [v.x, v.y, v.z].map((n) => n.toFixed(5)).join(',');
const edgeKey = (a, b) => [pointKey(a), pointKey(b)].sort().join('|');
export function createMeasurementSnap() {
  const cache = new Map();
  function edges(geometry) {
    if (cache.has(geometry)) {
      const value = cache.get(geometry);
      cache.delete(geometry);
      cache.set(geometry, value);
      return value;
    }
    const edgeGeometry = new THREE.EdgesGeometry(geometry, 1),
      p = edgeGeometry.getAttribute('position'),
      keys = new Set();
    for (let i = 0; i < p.count; i += 2)
      keys.add(
        edgeKey(
          new THREE.Vector3().fromBufferAttribute(p, i),
          new THREE.Vector3().fromBufferAttribute(p, i + 1)
        )
      );
    edgeGeometry.dispose();
    cache.set(geometry, keys);
    if (cache.size > 3) cache.delete(cache.keys().next().value);
    return keys;
  }
  return {
    pick(hit, camera, rect, client, snap, visible) {
      if (!hit) return null;
      const position = hit.point.clone(),
        candidates = [];
      const local = [hit.face.a, hit.face.b, hit.face.c].map((i) =>
        new THREE.Vector3().fromBufferAttribute(
          hit.object.geometry.attributes.position,
          i
        )
      );
      const world = local.map((v) =>
        v.clone().applyMatrix4(hit.object.matrixWorld)
      );
      const screen = (v) => {
        const p = v.clone().project(camera);
        return {
          x: rect.left + ((p.x + 1) * rect.width) / 2,
          y: rect.top + ((1 - p.y) * rect.height) / 2,
          z: p.z,
        };
      };
      const add = (point, kind) => {
        const p = screen(point);
        const d = Math.hypot(p.x - client.x, p.y - client.y);
        if (p.z >= -1 && p.z <= 1 && d <= 12 && visible(point.toArray()))
          candidates.push({ point, kind, d });
      };
      if (snap) {
        world.forEach((v) => add(v, 'vertex'));
        const realEdges = edges(hit.object.geometry);
        for (let i = 0; i < 3; i++) {
          const j = (i + 1) % 3;
          if (!realEdges.has(edgeKey(local[i], local[j]))) continue;
          // Closest point on a real mesh edge; triangulation diagonals are excluded.
          add(
            new THREE.Line3(world[i], world[j]).closestPointToPoint(
              position,
              true,
              new THREE.Vector3()
            ),
            'edge'
          );
        }
      }
      candidates.sort(
        (a, b) =>
          (a.kind === 'vertex' ? 0 : 1) - (b.kind === 'vertex' ? 0 : 1) ||
          a.d - b.d
      );
      const best = candidates[0];
      return {
        position: (best?.point || position).toArray(),
        elementId: hit.object.userData.expressID,
        snap: best?.kind || 'surface',
      };
    },
    clear() {
      cache.clear();
    },
  };
}
