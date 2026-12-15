export class AnimationLoop {
  constructor(update, { request = requestAnimationFrame, cancel = cancelAnimationFrame, now = () => performance.now() } = {}) {
    this.update = update; this.request = request; this.cancel = cancel; this.now = now;
    this.frame = null; this.fps = 60; this.running = false;
    this.tick = time => {
      this.frame = null;
      if (!this.running) return;
      const elapsed = time - this.last;
      if (elapsed + .1 >= 1000 / this.fps) {
        this.last = time - (elapsed % (1000 / this.fps));
        this.update(Math.min(Math.max(0, (time - this.previous) / 1000), .1));
        this.previous = time;
      }
      if (this.running) this.frame = this.request(this.tick);
    };
  }
  start() {
    if (this.running) return;
    this.running = true; this.last = this.previous = this.now();
    this.frame = this.request(this.tick);
  }
  stop() {
    this.running = false;
    if (this.frame !== null) this.cancel(this.frame);
    this.frame = null;
  }
}
