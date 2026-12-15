// Wall-clock deadlines avoid timer drift after suspend or busy frames.
class FocusTimer {
  constructor(now = Date.now) { this.now = now; this.stop(); }
  stop() { this.phase = 'stopped'; this.deadline = 0; this.remaining = 0; this.paused = false; }
  start(minutes) { this.phase = 'focus'; this.paused = false; this.deadline = this.now() + minutes * 60000; }
  togglePause() {
    if (this.phase === 'stopped') return;
    if (this.paused) this.deadline = this.now() + this.remaining;
    else this.remaining = Math.max(0, this.deadline - this.now());
    this.paused = !this.paused;
  }
  tick(focusMinutes, breakMinutes) {
    if (this.phase === 'stopped' || this.paused || this.now() < this.deadline) return false;
    this.phase = this.phase === 'focus' ? 'break' : 'focus';
    this.deadline = this.now() + (this.phase === 'focus' ? focusMinutes : breakMinutes) * 60000;
    return true;
  }
  snapshot() { return { phase: this.phase, paused: this.paused, remaining: this.phase === 'stopped' ? 0 : Math.max(0, this.paused ? this.remaining : this.deadline - this.now()) }; }
}
module.exports = { FocusTimer };
