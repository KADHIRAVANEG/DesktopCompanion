import * as THREE from 'three';
export function bindInteractions({ canvas, camera, getVrm, api, getSettings, mouse, react, empty }) {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let drag = null, lastHit, lastTest = 0;
  function report(force = false) {
    if (!force && performance.now() - lastTest < 100) return;
    lastTest = performance.now();
    if (getSettings().clickThrough || !getSettings().transparentPassthrough) return;
    const vrm = getVrm();
    let hit = !vrm || empty();
    if (vrm && mouse.x >= 0 && mouse.x <= 1 && mouse.y >= 0 && mouse.y <= 1) {
      pointer.set(mouse.x * 2 - 1, 1 - mouse.y * 2);
      vrm.scene.updateMatrixWorld(true);
      raycaster.setFromCamera(pointer, camera);
      hit ||= raycaster.intersectObject(vrm.scene, true).some(entry => entry.object.isMesh && entry.object.visible && entry.object.material && (Array.isArray(entry.object.material) ? entry.object.material : [entry.object.material]).some(m => m.visible && m.opacity > .01));
    }
    hit ||= !!drag;
    if (hit !== lastHit) { api.reportHit(hit); lastHit = hit; }
  }
  const cursor = api.onCursorMove(({ nx, ny }) => {
    mouse.x = nx; mouse.y = ny; report();
  });
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    react();
    if (getSettings().positionLocked) return;
    drag = { x: event.screenX, y: event.screenY };
    canvas.setPointerCapture(event.pointerId);
    report(true);
  });
  canvas.addEventListener('pointermove', event => {
    mouse.x = event.clientX / window.innerWidth; mouse.y = event.clientY / window.innerHeight;
    if (drag) {
      api.dragBy(event.screenX - drag.x, event.screenY - drag.y);
      drag = { x: event.screenX, y: event.screenY };
    }
    report();
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(name, () => { if (drag) api.finishDrag(); drag = null; report(true); });
  window.addEventListener('blur', () => { if (drag) api.finishDrag(); drag = null; report(true); });
  canvas.addEventListener('contextmenu', event => { event.preventDefault(); api.openSettings(); });
  window.addEventListener('keydown', event => { if (event.key === 'Escape') api.hideMascot(); });
  return { report, reset: () => { lastHit = undefined; report(true); }, dispose: cursor };
}
