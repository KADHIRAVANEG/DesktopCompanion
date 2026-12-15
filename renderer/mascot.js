import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

const api = window.companion;
const root = document.getElementById('root');
const toastEl = document.getElementById('toast');

let toastTimer = null;
function showToast(msg) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 4000);
}

// ---------- three.js scene ----------
const scene = new THREE.Scene();
scene.background = null;

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
camera.position.set(0, 1.35, 2.2);
camera.lookAt(0, 1.25, 0);

// Low-power renderer: no MSAA, capped pixel ratio, low-power GPU hint.
const renderer = new THREE.WebGLRenderer({
  alpha: true,
  antialias: false,
  powerPreference: 'low-power',
  stencil: false,
  depth: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = false;
root.appendChild(renderer.domElement);

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
resize();
window.addEventListener('resize', resize);

// Lighting
const key = new THREE.DirectionalLight(0xffffff, 1.8);
key.position.set(1, 2, 1.5);
scene.add(key);
const fill = new THREE.HemisphereLight(0xffffff, 0x444466, 0.8);
scene.add(fill);

// ---------- VRM ----------
const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));

let currentVrm = null;
let currentVrmPath = null;
let loadSequence = 0;
const clock = new THREE.Clock();
let userScale = 1.0;
let dragging = false;

// Empty-state UI
const emptyEl = document.createElement('div');
emptyEl.id = 'empty';
emptyEl.innerHTML = `
  <div>
    <div>No avatar loaded.</div>
    <div style="opacity:.75;margin-top:6px;">Drop a <code>.vrm</code> file here, or</div>
    <button id="empty-pick">Choose VRM…</button>
  </div>
`;
document.body.appendChild(emptyEl);
emptyEl.querySelector('#empty-pick').addEventListener('click', async () => {
  const picked = await api.pickVrm();
  if (picked) await loadVrmFromPath(picked);
});

function showEmpty(show) {
  emptyEl.style.display = show ? 'flex' : 'none';
}

async function loadVrmFromPath(filePath) {
  if (!filePath) return;
  const sequence = ++loadSequence;
  const bytes = await api.readVrmBytes(filePath);
  if (sequence !== loadSequence) return false;
  if (!bytes) {
    showToast('Could not read VRM file.');
    if (!currentVrm) showEmpty(true);
    return;
  }
  const blob = new Blob([bytes], { type: 'model/gltf-binary' });
  const url = URL.createObjectURL(blob);
  try {
    return await loadVrmFromUrl(url, filePath, sequence);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function loadVrmFromUrl(url, sourcePath = null, sequence = ++loadSequence) {
  try {
    const gltf = await loader.loadAsync(url);
    const vrm = gltf.userData.vrm;
    if (!vrm) throw new Error('Not a valid VRM file');
    if (sequence !== loadSequence) {
      VRMUtils.deepDispose(vrm.scene);
      return false;
    }
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(vrm);

    if (currentVrm) {
      scene.remove(currentVrm.scene);
      VRMUtils.deepDispose(currentVrm.scene);
    }
    currentVrm = vrm;
    currentVrmPath = sourcePath;
    scene.add(vrm.scene);
    setScale(userScale);
    setupIdle(vrm);
    showEmpty(false);
    return true;
  } catch (err) {
    if (sequence !== loadSequence) return false;
    console.error('VRM load failed', err);
    showToast(`Failed to load VRM: ${err.message}`);
    if (!currentVrm) showEmpty(true);
    return false;
  }
}

function setScale(s) {
  userScale = s;
  if (currentVrm) currentVrm.scene.scale.setScalar(s);
}

// Procedural idle: relaxed A-pose + blink/breathe state.
function setupIdle(vrm) {
  vrm._blinkTimer = 2 + Math.random() * 2;
  vrm._breathePhase = 0;

  const humanoid = vrm.humanoid;
  if (humanoid) {
    const leftUpperArm = humanoid.getNormalizedBoneNode('leftUpperArm');
    const rightUpperArm = humanoid.getNormalizedBoneNode('rightUpperArm');
    if (leftUpperArm) leftUpperArm.rotation.z = 1.1;
    if (rightUpperArm) rightUpperArm.rotation.z = -1.1;

    const leftShoulder = humanoid.getNormalizedBoneNode('leftShoulder');
    const rightShoulder = humanoid.getNormalizedBoneNode('rightShoulder');
    if (leftShoulder) leftShoulder.rotation.z = 0.2;
    if (rightShoulder) rightShoulder.rotation.z = -0.2;
  }
}

// ---------- Look at cursor ----------
const mouse = { x: 0.5, y: 0.5 };
window.addEventListener('mousemove', (e) => {
  mouse.x = e.clientX / window.innerWidth;
  mouse.y = e.clientY / window.innerHeight;
});
api.onCursorMove?.(({ nx, ny }) => {
  mouse.x = nx;
  mouse.y = ny;
});

const lookTarget = new THREE.Object3D();
lookTarget.position.set(0, 1.35, 2);
scene.add(lookTarget);

// ---------- Dragging the window ----------
let dragStart = null;
renderer.domElement.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  dragging = true;
  dragStart = { sx: e.screenX, sy: e.screenY };
});
window.addEventListener('mousemove', (e) => {
  if (!dragging || !dragStart) return;
  const dx = e.screenX - dragStart.sx;
  const dy = e.screenY - dragStart.sy;
  if (dx === 0 && dy === 0) return;
  api.dragBy(dx, dy);
  dragStart = { sx: e.screenX, sy: e.screenY };
});
window.addEventListener('mouseup', () => {
  dragging = false;
  dragStart = null;
});

// Right-click -> open settings; Escape -> hide
renderer.domElement.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  api.openSettings();
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') api.hideMascot();
});

// ---------- Drag-drop VRM ----------
['dragover', 'dragenter'].forEach((ev) => window.addEventListener(ev, (e) => { e.preventDefault(); }));
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  const file = e.dataTransfer.files?.[0];
  if (!file) return;
  if (!file.name.toLowerCase().endsWith('.vrm')) {
    showToast('Please drop a .vrm file.');
    return;
  }
  const sequence = ++loadSequence;
  const droppedPath = api.getPathForFile(file);
  const buf = await file.arrayBuffer();
  const blob = new Blob([buf], { type: 'model/gltf-binary' });
  const url = URL.createObjectURL(blob);
  try {
    const loaded = await loadVrmFromUrl(url, droppedPath, sequence);
    if (loaded && droppedPath) await api.setSettings({ vrmPath: droppedPath });
  } finally {
    URL.revokeObjectURL(url);
  }
});

// ---------- Animation loop ----------
let fpsCap = 60;
let frameInterval = 1000 / fpsCap;
let lastFrame = 0;
let rafId = null;
let visible = document.visibilityState === 'visible';

function startLoop() {
  if (rafId !== null) return;
  clock.getDelta();
  lastFrame = performance.now();
  rafId = requestAnimationFrame(tick);
}

function stopLoop() {
  if (rafId === null) return;
  cancelAnimationFrame(rafId);
  rafId = null;
}

document.addEventListener('visibilitychange', () => {
  visible = document.visibilityState === 'visible';
  if (visible) startLoop();
  else stopLoop();
});

function tick(now) {
  if (!visible) {
    rafId = null;
    return;
  }
  rafId = requestAnimationFrame(tick);
  if (now - lastFrame < frameInterval) return;
  lastFrame = now;

  const dt = Math.min(clock.getDelta(), 0.1);
  if (!currentVrm) return;

  // Breathing
  currentVrm._breathePhase = (currentVrm._breathePhase || 0) + dt;
  const breath = Math.sin(currentVrm._breathePhase * 1.2) * 0.015;
  const chest = currentVrm.humanoid?.getNormalizedBoneNode('chest') || currentVrm.humanoid?.getNormalizedBoneNode('spine');
  if (chest) chest.rotation.x = breath;

  // Subtle head sway toward cursor
  const clampedX = Math.max(-0.5, Math.min(1.5, mouse.x));
  const clampedY = Math.max(-0.5, Math.min(1.5, mouse.y));
  const head = currentVrm.humanoid?.getNormalizedBoneNode('head');
  if (head) {
    const yaw = (clampedX - 0.5) * 0.45;
    const pitch = (clampedY - 0.5) * 0.28;
    head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, yaw, 0.15);
    head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, pitch, 0.15);
  }

  lookTarget.position.set((clampedX - 0.5) * 2, 1.35 - (clampedY - 0.5) * 1.2, 2);
  if (currentVrm.lookAt) currentVrm.lookAt.target = lookTarget;

  // Blink
  currentVrm._blinkTimer -= dt;
  if (currentVrm.expressionManager) {
    let v = currentVrm.expressionManager.getValue('blink') ?? 0;
    if (currentVrm._blinkTimer <= 0) {
      v = Math.min(1, v + dt * 12);
      if (v >= 1) currentVrm._blinkTimer = 2 + Math.random() * 3;
    } else {
      v = Math.max(0, v - dt * 12);
    }
    currentVrm.expressionManager.setValue('blink', v);
  }

  currentVrm.update(dt);
  renderer.render(scene, camera);
}

if (visible) startLoop();

// ---------- Boot ----------
(async () => {
  const s = await api.getSettings();
  userScale = s.scale ?? 1;
  fpsCap = Math.max(15, Math.min(120, s.fpsCap ?? 60));
  frameInterval = 1000 / fpsCap;
  if (s.vrmPath) {
    await loadVrmFromPath(s.vrmPath);
  } else {
    showEmpty(true);
  }
  api.onSettingsUpdated(async (next) => {
    if (next.scale !== userScale) setScale(next.scale);
    if (next.fpsCap && next.fpsCap !== fpsCap) {
      fpsCap = Math.max(15, Math.min(120, next.fpsCap));
      frameInterval = 1000 / fpsCap;
    }
    if (next.vrmPath && next.vrmPath !== currentVrmPath) {
      await loadVrmFromPath(next.vrmPath);
    }
  });
})();
