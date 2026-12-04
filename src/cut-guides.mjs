import * as THREE from './vendor/three.module.js';
// Render separately so guides are not themselves clipped or pickable.
export function createCutGuides(bounds) {
  const scene = new THREE.Scene(),
    guides = [];
  if (!bounds.isEmpty()) {
    const size = bounds.getSize(new THREE.Vector3()),
      center = bounds.getCenter(new THREE.Vector3());
    for (let i = 0; i < 3; i++) {
      const axis = ['x', 'y', 'z'][i],
        color = [0xc7475c, 0x297caa, 0x7d55c7][i];
      const dimensions =
        i === 0
          ? [size.z, size.y]
          : i === 1
            ? [size.x, size.z]
            : [size.x, size.y];
      const geometry = new THREE.PlaneGeometry(
        Math.max(dimensions[0] * 1.12, 0.1),
        Math.max(dimensions[1] * 1.12, 0.1)
      );
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          depthWrite: false,
          depthTest: false,
        })
      );
      mesh.add(
        new THREE.LineSegments(
          new THREE.EdgesGeometry(geometry),
          new THREE.LineBasicMaterial({
            color,
            transparent: true,
            opacity: 0.85,
            depthTest: false,
            depthWrite: false,
          })
        )
      );
      mesh.position.copy(center);
      if (i === 0) mesh.rotation.y = Math.PI / 2;
      if (i === 1) mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      scene.add(mesh);
      guides.push({ axis, mesh });
    }
  }
  return {
    scene,
    update(state) {
      for (const { axis, mesh } of guides) {
        mesh.visible =
          state[axis].enabled && bounds.max[axis] - bounds.min[axis] > 1e-9;
        mesh.position[axis] =
          bounds.min[axis] +
          ((bounds.max[axis] - bounds.min[axis]) * state[axis].position) / 100;
      }
    },
    dispose() {
      scene.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      scene.clear();
    },
  };
}
