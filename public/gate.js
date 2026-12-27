// Lets sound through only while someone may be speaking, so silence costs next to nothing.
const CHUNK = 1600, BEFORE = 3, AFTER = 12; // tenths of a second kept before a sound begins and after it ends
registerProcessor('gate', class extends AudioWorkletProcessor {
  constructor() { super(); this.chunk = new Float32Array(CHUNK); this.at = 0; this.past = []; this.left = 0; this.floor = 0.004; }
  process([[input]]) {
    if (!input) return true;
    for (let i = 0; i < input.length; i++) {
      this.chunk[this.at++] = input[i];
      if (this.at < CHUNK) continue;
      let sum = 0; for (const v of this.chunk) sum += v * v;
      const level = Math.sqrt(sum / CHUNK);
      this.floor += (level - this.floor) * (level < this.floor ? 0.2 : 0.004); // the room's own noise: falls fast, rises slowly
      const loud = level > Math.max(0.0035, this.floor * 1.9);
      if (loud && this.left === 0) for (const c of this.past) this.port.postMessage(c);
      if (loud) this.left = AFTER;
      if (this.left > 0) { this.port.postMessage(this.chunk); if (--this.left === 0) this.port.postMessage(null); this.past = []; }
      else { this.past.push(this.chunk); if (this.past.length > BEFORE) this.past.shift(); }
      this.chunk = new Float32Array(CHUNK); this.at = 0;
    }
    return true;
  }
});
