/** Longest each phase may last, in milliseconds. */
export const LIMITS = {
  opening: 15000, // the camera has to start
  look: 24000,    // the camera page ends its own look sooner; this is the backstop
  web: 60000,     // one web, however busy
  train: 120000,
  silent: 2500,   // a web that stops drawing has hung
  closing: 1200,  // the closing animation
};
/** How long the closing message stays up once the camera is off. */
export const MESSAGE = { missed: 1700, unclear: 4500, camera: 7000, failed: 3500, trained: 0, cancelled: 0 };

/**
 * One press of the key, from camera on to camera off.
 *
 * Every phase has a deadline, and every deadline leads back to 'idle' through finish(),
 * which removes everything from the screen. Nothing else decides when to stop, so
 * neither a hung page nor a crashed graphics driver can leave the screen covered.
 *
 * `act` does the real work: begin, train, open, close, cameraOff, say, clear, log.
 */
export class Session {
  phase = 'idle';
  #deadline = null;
  #silence = null;
  #pressedAt = -Infinity;
  #beganAt = -Infinity;

  constructor(act) { this.act = act; }

  /** The key starts a look, or ends whatever is going on. Holding it down counts once. */
  press(now = Date.now()) {
    const held = now - this.#pressedAt < 200 || (this.phase !== 'idle' && now - this.#beganAt < 800);
    this.#pressedAt = now;
    if (held) return;
    if (this.phase === 'closing') this.finish();
    if (this.phase !== 'idle') return this.end('cancelled');
    this.#beganAt = now;
    this.#enter('opening');
    this.act.begin();
  }

  train(kind) {
    if (this.phase === 'closing') this.finish();
    if (this.phase !== 'idle') return;
    this.#enter('train');
    this.act.train(kind);
  }

  /** Real camera frames are arriving. */
  live() { if (this.phase === 'opening') this.#enter('look'); }

  /** The web-shooter pose: the first opens the web, the next puts it away. */
  shot(origin) {
    if (this.phase === 'web') return this.end('closed');
    if (this.phase !== 'look') return;
    this.#enter('web');
    this.beat();
    this.act.open(origin);
  }

  /** The web page says it is still drawing. */
  beat() {
    if (this.phase !== 'web') return;
    clearTimeout(this.#silence);
    this.#silence = setTimeout(() => this.end('hung'), LIMITS.silent);
  }

  end(reason) {
    if (this.phase === 'idle' || this.phase === 'closing') return;
    const web = this.phase === 'web';
    this.act.log(`ended: ${reason} (${this.phase})`);
    this.#enter('closing');
    this.act.cameraOff();
    if (reason === 'hung' || reason === 'crashed') return this.finish();
    this.act.say(reason);
    if (web) this.act.close(reason);
    else this.#wait(MESSAGE[reason] ?? 0);
  }

  /** The closing animation is over. */
  closed() { if (this.phase === 'closing') this.finish(); }

  finish() {
    clearTimeout(this.#deadline); clearTimeout(this.#silence);
    this.phase = 'idle';
    this.act.clear();
  }

  #enter(phase) {
    this.phase = phase;
    clearTimeout(this.#silence);
    this.#wait(LIMITS[phase]);
  }

  #wait(ms) {
    clearTimeout(this.#deadline);
    const phase = this.phase;
    this.#deadline = setTimeout(() => {
      if (phase === 'closing') this.finish();
      else this.end(phase === 'opening' ? 'camera' : phase === 'look' ? 'missed' : 'timeout');
    }, ms);
  }
}
