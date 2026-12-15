import * as THREE from 'three';
import { AvatarLoader } from './avatar-loader.js';
import { Behaviour } from './behaviour.js';
export function createPreview(canvas, api, onThumbnail) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, .01, 100);
  const light = new THREE.DirectionalLight(0xffffff, 2); light.position.set(1, 2, 3);
  scene.add(light, new THREE.HemisphereLight(0xffffff, 0x444466, 1));
  let current;
  const draw = () => {
    renderer.setSize(canvas.clientWidth || 280, canvas.clientHeight || 240, false);
    camera.aspect = canvas.width / canvas.height; camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };
  const loader = new AvatarLoader({
    read: path => api.readVrmBytes(path),
    attach(vrm, previous) {
      if (previous) scene.remove(previous.scene);
      current = vrm;
      if (!vrm) { renderer.clear(); return; }
      new Behaviour().update(vrm, 0);
      vrm.update(0); scene.add(vrm.scene);
      const box = new THREE.Box3().setFromObject(vrm.scene);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      camera.position.set(center.x, center.y, center.z + Math.max(size.y, size.x) * 1.9);
      camera.lookAt(center); draw();
    },
  });
  const observer = new ResizeObserver(draw); observer.observe(canvas);
  return {
    async load(path) {
      const loaded = await loader.load(path);
      if (loaded && current) { draw(); onThumbnail(path, canvas.toDataURL('image/png')); }
      return loaded;
    },
    dispose() { observer.disconnect(); loader.clear(); renderer.dispose(); },
  };
}
