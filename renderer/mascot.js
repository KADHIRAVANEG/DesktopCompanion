import * as THREE from 'three';
import { AvatarLoader } from './avatar-loader.js';
import { AnimationLoop } from './animation-loop.js';
import { Behaviour } from './behaviour.js';
import { bindInteractions } from './interactions.js';
const api = window.companion;
const root = document.getElementById('root');
const empty = document.getElementById('empty');
const status = document.getElementById('loading');
const toast = document.getElementById('toast');
let settings = {}, nativeVisible = true, toastTimer, currentVrm;
let behaviour = new Behaviour();
const mouse = { x: .5, y: .5 };
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, .1, 20);
camera.position.set(0, 1.35, 2.2); camera.lookAt(0, 1.25, 0);
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'low-power', stencil: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setClearColor(0, 0); renderer.outputColorSpace = THREE.SRGBColorSpace;
root.appendChild(renderer.domElement);
const light = new THREE.DirectionalLight(0xffffff, 1.8); light.position.set(1, 2, 1.5);
scene.add(light, new THREE.HemisphereLight(0xffffff, 0x444466, .8));
const lookTarget = new THREE.Object3D(); scene.add(lookTarget);
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();
function showToast(message) {
  toast.textContent = message; toast.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 5000);
}
const loop = new AnimationLoop(dt => {
  if (!currentVrm) return;
  const state = behaviour.update(currentVrm, dt, settings);
  const x = settings.cursorTracking && state !== 'sleep' ? THREE.MathUtils.clamp(mouse.x, -.5, 1.5) : .5;
  const y = settings.cursorTracking && state !== 'sleep' ? THREE.MathUtils.clamp(mouse.y, -.5, 1.5) : .5;
  const head = currentVrm.humanoid?.getNormalizedBoneNode('head');
  if (head) {
    const smooth = 1 - Math.exp(-10 * dt);
    head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, (x - .5) * .45, smooth);
    head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, state === 'sleep' ? .2 : (y - .5) * .28, smooth);
  }
  lookTarget.position.set((x - .5) * 2, 1.35 - (y - .5) * 1.2, 2);
  if (currentVrm.lookAt) currentVrm.lookAt.target = lookTarget;
  currentVrm.update(dt); renderer.render(scene, camera);
  // Refresh hit tests as the animated mesh moves under a stationary pointer.
  if (settings.transparentPassthrough) interactions.report();
});
function syncLoop() {
  if (nativeVisible && document.visibilityState === 'visible' && currentVrm) loop.start(); else loop.stop();
}
const avatar = new AvatarLoader({
  read: path => api.readVrmBytes(path),
  attach(vrm, previous) {
    if (previous) scene.remove(previous.scene);
    currentVrm = vrm;
    if (vrm) { vrm.scene.scale.setScalar(settings.scale ?? 1); scene.add(vrm.scene); behaviour = new Behaviour(); }
    empty.hidden = !!vrm;
    renderer.clear(); syncLoop();
  },
  progress(loading) { status.hidden = !loading; root.setAttribute('aria-busy', String(loading)); },
});
const interactions = bindInteractions({
  canvas: renderer.domElement, camera, getVrm: () => currentVrm, api, getSettings: () => settings, mouse,
  react: () => behaviour.react(), empty: () => !empty.hidden,
});
async function paint(next) {
  settings = next; loop.fps = next.fpsCap;
  if (currentVrm) currentVrm.scene.scale.setScalar(next.scale);
  interactions.reset();
  try {
    if (next.vrmPath) await avatar.load(next.vrmPath);
    else avatar.clear();
  } catch (error) { showToast(`Could not load avatar: ${error.message}`); }
}
const unsubscribe = [api.onSettingsUpdated(paint), api.onVisibility(value => { nativeVisible = value; syncLoop(); }), api.onMessage(showToast)];
document.addEventListener('visibilitychange', syncLoop);
document.getElementById('empty-pick').addEventListener('click', () => api.pickVrm().catch(error => showToast(error.message)));
for (const type of ['dragover', 'dragenter']) window.addEventListener(type, event => event.preventDefault());
window.addEventListener('drop', async event => {
  event.preventDefault();
  const file = event.dataTransfer.files?.[0];
  if (!file) return;
  if (!file.name.toLowerCase().endsWith('.vrm') || file.size > 64 * 1024 * 1024) { showToast('Drop a .vrm file under 64 MiB.'); return; }
  status.hidden = false;
  try { await api.importVrm(new Uint8Array(await file.arrayBuffer())); }
  catch (error) { showToast(error.message); }
  finally { status.hidden = true; }
});
window.addEventListener('beforeunload', () => { loop.stop(); avatar.clear(); interactions.dispose(); unsubscribe.forEach(off => off()); renderer.dispose(); });
(async () => { const runtime = await api.getRuntime(); nativeVisible = runtime.visible; await paint(await api.getSettings()); })().catch(error => showToast(error.message));
