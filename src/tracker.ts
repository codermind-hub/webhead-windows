import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { brightness, openCamera, pickCamera } from './camera';
import type { P } from './gesture';

export type Seen = { image: P[]; world: P[]; side: 'Left' | 'Right' };

/** Reads hands from the camera, which runs only between start() and stop(). Hand tracking loads while the camera opens. */
export class Tracker {
  private loading: Promise<HandLandmarker> | null = null;
  private stream: MediaStream | null = null;
  private stopping = new AbortController();
  private hands: 1 | 2 = 2;
  label = '';
  /** How light the picture is, from 0 to 255. Under 6 is a closed shutter. */
  light = 128;
  private boosted = document.createElement('canvas');
  /** Average time spent on a frame, in milliseconds. */
  cost = 0;

  constructor(private video: HTMLVideoElement) {}

  load() { return (this.loading ??= this.build().catch(e => { this.loading = null; throw e; })); }

  private async build() {
    const base = new URL('.', location.href).href;
    const made = await HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(`${base}wasm`), {
      baseOptions: { modelAssetPath: `${base}hand_landmarker.task` }, runningMode: 'VIDEO', numHands: 2,
      // Eager rather than careful: the camera only runs because someone is about to raise a hand.
      minHandDetectionConfidence: 0.3, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.4,
    });
    // The first picture takes far longer than the rest, so spend it on a blank one.
    const blank = document.createElement('canvas'); blank.width = 64; blank.height = 48;
    blank.getContext('2d')!.fillRect(0, 0, 64, 48);
    made.detectForVideo(blank, performance.now());
    return made;
  }

  /** Looking for two hands costs twice the time, so it is only done until one of them has shot. */
  async follow(hands: 1 | 2) {
    if (!this.loading || this.hands === hands) return;
    this.hands = hands;
    await (await this.loading).setOptions({ numHands: hands });
    this.cost = 0;
  }

  /** Resolves when frames are arriving. `each` runs for every frame, `lost` once if the camera goes away. */
  async start(chosen: string, each: (hands: Seen[], now: number) => void, lost: (why: string) => void) {
    this.stop();
    const { signal } = this.stopping = new AbortController();
    const opening = navigator.mediaDevices.enumerateDevices().then(d => openCamera(this.video, pickCamera(d, chosen), signal));
    opening.catch(() => {}); // reported below; this covers the model failing first
    let landmarker: HandLandmarker;
    try { landmarker = await this.load(); } catch (e) { this.stop(); throw e; }
    this.stream = await opening;
    const track = this.stream.getVideoTracks()[0];
    this.label = track.label;
    void this.watch(landmarker, track, signal, each, lost);
  }

  private async watch(landmarker: HandLandmarker, track: MediaStreamTrack, signal: AbortSignal, each: (hands: Seen[], now: number) => void, lost: (why: string) => void) {
    let last = -1, seenAt = performance.now(), ended = false, count = 0;
    track.onended = () => { ended = true; };
    while (!signal.aborted) {
      const now = performance.now();
      if (this.video.currentTime !== last) {
        last = this.video.currentTime; seenAt = now;
        try {
          const r = landmarker.detectForVideo(this.readable(count++), now);
          const took = performance.now() - now;
          this.cost = this.cost ? this.cost + (took - this.cost) * 0.1 : took;
          each(r.landmarks.map((image, i) => ({ image, world: r.worldLandmarks[i], side: r.handedness[i]?.[0]?.categoryName === 'Left' ? 'Left' : 'Right' })), now);
        } catch (e) { this.stop(); return lost(`Hand tracking stopped. ${(e as Error).message}`); }
      } else if (ended || now - seenAt > 3000) { this.stop(); return lost('The camera stopped sending pictures.'); }
      await new Promise(r => setTimeout(r, 6));
    }
  }

  /**
   * A dark room gives a dark, grainy picture in which hands go unnoticed. Brightening alone also brightens the grain,
   * so it is smoothed as well. In tests that took finding a dim hand from never to nearly always.
   */
  private readable(count: number) {
    if (count % 15 === 0) this.light = brightness(this.video);
    if (this.light > 100 || this.light < 6) return this.video;
    const c = this.boosted, gain = Math.min(6, 130 / this.light);
    if (c.width !== this.video.videoWidth || c.height !== this.video.videoHeight) { c.width = this.video.videoWidth; c.height = this.video.videoHeight; }
    const g = c.getContext('2d')!;
    g.filter = `brightness(${gain.toFixed(2)}) blur(${gain > 2 ? 3 : 2}px)`;
    g.drawImage(this.video, 0, 0);
    return c;
  }

  stop() {
    this.stopping.abort(new DOMException('Stopped', 'AbortError'));
    this.stream?.getTracks().forEach(t => { t.onended = null; t.stop(); });
    this.stream = null;
    this.video.srcObject = null;
  }
}
