// The clock of a step that moves: a stretch of time from 0 to `span`, with named marks where something happens.
// It plays once and stops at the end; the reader can pause it, drag it (Scrubber.svelte), or jump mark to mark.
// A viz draws continuous motion from `t` and discrete phases from `passed`, the number of marks reached.
export interface Mark { at: number; label: string }

export class Timeline {
  t = $state(0);
  span = $state(0);
  marks = $state<Mark[]>([]);
  playing = $state(false);
  #speed = 1;          // timeline units per millisecond of real time
  #raf = 0;
  #last = 0;

  /** marks reached so far, 0 before the first */
  get passed() { return this.marks.filter((m) => m.at <= this.t).length; }
  get done() { return this.t >= this.span; }

  /** start a step's animation from 0; reduced motion shows its end instead */
  load(span: number, marks: Mark[], { speed = 1 } = {}) {
    this.stop();
    this.span = span;
    this.marks = marks;
    this.#speed = speed;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { this.t = span; return; }
    this.t = 0;
    this.play();
  }

  play() {
    if (this.done) this.t = 0;
    this.playing = true;
    this.#last = 0;
    cancelAnimationFrame(this.#raf);
    const tick = (now: number) => {
      if (this.#last) this.t = Math.min(this.span, this.t + (now - this.#last) * this.#speed);
      this.#last = now;
      if (this.done) { this.playing = false; return; }
      this.#raf = requestAnimationFrame(tick);
    };
    this.#raf = requestAnimationFrame(tick);
  }

  stop() { cancelAnimationFrame(this.#raf); this.playing = false; }
  /** a step that does not move: no scrubber */
  clear() { this.stop(); this.span = 0; this.marks = []; this.t = 0; }
  toggle() { if (this.playing) this.stop(); else this.play(); }
  seek(t: number) { this.t = Math.max(0, Math.min(this.span, t)); }

  /** jump to the next or previous mark (the end counts as one), and hold there */
  step(dir: 1 | -1) {
    this.stop();
    const stops = [0, ...this.marks.map((m) => m.at), this.span];
    const eps = 1e-6;
    const to = dir > 0 ? stops.find((a) => a > this.t + eps) : stops.findLast((a) => a < this.t - eps);
    if (to !== undefined) this.t = to;
  }
}
