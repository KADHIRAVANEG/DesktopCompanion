// A small procedural state machine; every frame starts from the neutral pose.
export class Behaviour {
  constructor(random = Math.random) { this.random = random; this.time = 0; this.state = 'idle'; this.until = 0; this.nextWave = 20; this.blink = 3; }
  react() { this.state = 'happy'; this.until = this.time + 2; }
  update(vrm, dt, { behaviour = 'idle', quietMode = false } = {}) {
    this.time += dt;
    if (quietMode) behaviour = 'idle';
    if (behaviour !== 'idle') this.state = behaviour;
    else if (quietMode || this.time >= this.until) this.state = 'idle';
    if (behaviour === 'idle' && !quietMode && this.state === 'idle' && this.time >= this.nextWave) {
      this.state = 'wave'; this.until = this.time + 3; this.nextWave = this.time + 25 + this.random() * 25;
    }
    const bone = name => vrm.humanoid?.getNormalizedBoneNode(name);
    const set = (name, x = 0, y = 0, z = 0) => bone(name)?.rotation.set(x, y, z);
    set('leftUpperArm', 0, 0, 1.1); set('rightUpperArm', 0, 0, -1.1);
    set('leftShoulder', 0, 0, .2); set('rightShoulder', 0, 0, -.2);
    for (const name of ['leftLowerArm', 'rightLowerArm', 'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg']) set(name);
    set('chest', Math.sin(this.time * 1.2) * .015);
    const hips = bone('hips');
    if (hips) { if (this.baseHips === undefined) this.baseHips = hips.position.y; hips.position.y = this.baseHips; }
    if (this.state === 'wave' || this.state === 'happy') {
      set('rightUpperArm', 0, 0, .6); set('rightLowerArm', 0, 0, .5 + Math.sin(this.time * 9) * .3);
    }
    if (this.state === 'sit') {
      set('leftUpperLeg', -1.45); set('rightUpperLeg', -1.45);
      set('leftLowerLeg', 1.5); set('rightLowerLeg', 1.5);
      if (hips) hips.position.y = this.baseHips - .35;
    }
    if (this.state === 'sleep') set('chest', .14);
    this.blink -= dt;
    if (this.blink < -.18) this.blink = 2 + this.random() * 3;
    const blink = this.state === 'sleep' ? 1 : this.blink < 0 ? Math.sin(-this.blink / .18 * Math.PI) : 0;
    vrm.expressionManager?.setValue('blink', blink);
    vrm.expressionManager?.setValue('happy', this.state === 'happy' ? .7 : 0);
    return this.state;
  }
}
