import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AvatarLoader } from '../renderer/avatar-loader.js';
import { AnimationLoop } from '../renderer/animation-loop.js';
import { Behaviour } from '../renderer/behaviour.js';
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const model = () => ({ scene: new THREE.Group(), meta: { metaVersion: '1' } });
test('concurrent settings updates share a single in-flight avatar load', async () => {
  const pending = deferred(); let reads = 0, attaches = 0;
  const vrm = model();
  const loader = new AvatarLoader({ read: () => { reads++; return pending.promise; }, parse: async () => ({ scene: vrm.scene, userData: { vrm } }), attach: () => attaches++, dispose: () => {} });
  const first = loader.load('A'); const second = loader.load('A');
  assert.equal(first, second); pending.resolve(new Uint8Array()); await first;
  await loader.load('A'); assert.equal(reads, 1); assert.equal(attaches, 1);
});
test('out-of-order parser completions never replace the newest avatar', async () => {
  const a = deferred(), b = deferred(); const attached = [], disposed = [];
  const old = model(), latest = model();
  const loader = new AvatarLoader({ read: async path => path, parse: path => path === 'A' ? a.promise : b.promise, attach: v => attached.push(v), dispose: v => disposed.push(v) });
  const loadA = loader.load('A'); await Promise.resolve();
  const loadB = loader.load('B'); await Promise.resolve();
  b.resolve({ scene: latest.scene, userData: { vrm: latest } }); await loadB;
  a.resolve({ scene: old.scene, userData: { vrm: old } }); await loadA;
  assert.deepEqual(attached, [latest]); assert.deepEqual(disposed, [old]); assert.equal(loader.path, 'B');
});
test('failed avatar switches retain the last usable avatar and allow retry', async () => {
  const vrm = model(); let fail = true;
  const loader = new AvatarLoader({ read: async path => { if (path === 'bad' && fail) throw new Error('Unreadable'); return new Uint8Array(); }, parse: async () => ({ scene: vrm.scene, userData: { vrm } }), attach: () => {}, dispose: () => {} });
  await loader.load('good'); await assert.rejects(loader.load('bad'));
  assert.equal(loader.current, vrm); assert.equal(loader.path, 'good');
  fail = false; assert.equal(await loader.load('bad'), true);
});
test('hidden loops cancel scheduling, resume without a jump, and clamp long frames', () => {
  let callback, canceled = 0, now = 0; const deltas = [];
  const loop = new AnimationLoop(dt => deltas.push(dt), { request: fn => { callback = fn; return 1; }, cancel: () => canceled++, now: () => now });
  loop.start(); callback(20); assert.equal(deltas.length, 1);
  loop.stop(); assert.equal(canceled, 1); callback(10000); assert.equal(deltas.length, 1);
  now = 10000; loop.start(); callback(10020); assert.ok(deltas[1] <= .021);
  callback(20000); assert.equal(deltas.at(-1), .1);
  loop.stop(); assert.equal(loop.frame, null);
});
test('behaviour transitions reset limbs and quiet mode suppresses reactions', () => {
  const bones = new Map(['hips', 'chest', 'rightUpperArm', 'rightLowerArm', 'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg'].map(name => [name, new THREE.Object3D()]));
  const expressions = new Map();
  const vrm = { humanoid: { getNormalizedBoneNode: name => bones.get(name) }, expressionManager: { setValue: (name, value) => expressions.set(name, value) } };
  const behaviour = new Behaviour(() => .5);
  behaviour.update(vrm, .1, { behaviour: 'sit' }); assert.ok(bones.get('leftUpperLeg').rotation.x < -1);
  behaviour.update(vrm, .1); assert.equal(bones.get('leftUpperLeg').rotation.x, 0);
  behaviour.react(); behaviour.update(vrm, .1); assert.equal(expressions.get('happy'), .7);
  behaviour.update(vrm, .1, { quietMode: true }); assert.equal(expressions.get('happy'), 0);
  behaviour.update(vrm, .1, { behaviour: 'sleep' }); assert.equal(expressions.get('blink'), 1);
});
