import type { Slot } from './layout';
import { BURST, Looks, Placed, Scene, grown } from './scene';
import { HUB } from './silk';
import { Swing, swing } from './swing';
import { flatTile, letter } from './tile';
import type { Web } from './web';

type G = CanvasRenderingContext2D;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const SPOKES = 24, TURNS = 10;
const uneven = (i: number) => Math.sin(i * 12.9898) * 0.5;

/** The web as fine strokes. Also used for the small picture of the web in setup. */
export function drawWeb(g: G, grow: number, now: number, w: number, h: number, weight = 1) {
  if (grow <= 0) return;
  const hub = { x: HUB.x * w, y: HUB.y * h };
  const ends = Array.from({ length: SPOKES }, (_, i) => {
    const a = ((i + uneven(i) * 0.42) / SPOKES) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
    const reach = Math.min(Math.abs(((x > 0 ? w * 1.04 : -w * 0.04) - hub.x) / (x || 1e-6)), Math.abs(((y > 0 ? h * 1.05 : -h * 0.05) - hub.y) / (y || 1e-6)));
    return { x: x * reach, y: y * reach };
  });
  const k = 1 - (1 - clamp(grow * 1.3)) ** 3;
  const at = (i: number, r: number) => { const e = ends[((i % SPOKES) + SPOKES) % SPOKES], s = r * k, wave = Math.sin(now / 900 + i + r * 5) * Math.sin(r * Math.PI) * h / 500; return { x: hub.x + e.x * s + wave, y: hub.y + e.y * s + wave }; };
  const light = g.createRadialGradient(w * 0.3, 0, 0, w * 0.3, 0, w); light.addColorStop(0, 'rgba(236,242,255,.85)'); light.addColorStop(1, 'rgba(200,212,240,.34)');
  g.strokeStyle = light; g.lineCap = 'round';
  g.lineWidth = 1.5 * weight; g.beginPath(); ends.forEach((_, i) => { const p = at(i, 1); g.moveTo(hub.x, hub.y); g.lineTo(p.x, p.y); }); g.stroke();
  g.lineWidth = 0.9 * weight; g.globalAlpha *= clamp(grow * 1.6 - 0.5); g.beginPath();
  const turn = (m: number) => 0.075 + 0.84 * (m / (TURNS * SPOKES)) ** 1.1;
  for (let m = 0; m < TURNS * SPOKES; m++) {
    const p = at(m, turn(m)), q = at(m + 1, turn(m + 1)), c = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    g.moveTo(p.x, p.y); g.quadraticCurveTo(c.x + (hub.x - c.x) * 0.075, c.y + (hub.y - c.y) * 0.075, q.x, q.y);
  }
  g.stroke(); g.globalAlpha = 1;
}

/** The same web without 3D, for PCs whose graphics are slow, missing or misbehaving. A small ring stands in for the glove. */
export function createSimpleScene(canvas: HTMLCanvasElement, looks: Looks): Scene {
  const g = canvas.getContext('2d')!;
  type Hung = Slot & { face: HTMLCanvasElement; state: Swing; lift: number; px: number; py: number };
  let tiles: Hung[] = [], flying: { id: string; at: number } | null = null, last = 0, wasOpen = false, fist = 0;
  return {
    ready: Promise.resolve(),
    burst(id, now) { flying = id ? { id, at: now } : null; },
    setApps(slots) { tiles = slots.map(s => ({ ...s, state: { angle: 0, speed: 0 }, lift: 0, px: 0, py: 0, face: flatTile(looks.get(s.id) ?? letter(s.name)) })); },
    frame(web: Web, now, ui, hand): Placed[] {
      const w = innerWidth, h = innerHeight, dt = Math.min(Math.max(now - last, 0) / 1000, 0.05), grow = grown(web, now), ease = (s: number) => 1 - Math.exp(-dt * s);
      last = now;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      g.clearRect(0, 0, w, h);
      if (web.open && !wasOpen) tiles.forEach((t, i) => { t.state = { angle: (i % 2 ? 1 : -1) * 0.13, speed: 0 }; });
      wasOpen = web.open;
      drawWeb(g, grow, now, w, h, h / 1000);
      const size = Math.min(w, h) * 0.148, out = flying ? clamp((now - flying.at) / BURST) : 0, busy = !!(ui?.hover || ui?.grabbed);
      const thread = (x1: number, y1: number, x2: number, y2: number, width: number, light: number) => { g.strokeStyle = `rgba(230,238,255,${light})`; g.lineWidth = width; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
      tiles.forEach((t, i) => {
        const mine = flying?.id === t.id, held = ui?.grabbed === t.id, lit = ui?.hover === t.id && !held, come = clamp((grow - 0.3 - i * 0.035) / 0.46), far = 1 - (1 - come) ** 3, seen = mine ? 1 - out ** 2.2 : clamp(come * 2.4);
        if (seen <= 0) return;
        t.lift += ((lit || held ? 1 : 0) - t.lift) * ease(14);
        let scale = size * (0.35 + 0.65 * far) * (1 + t.lift * 0.13), turn = 0;
        if (mine) { t.px += (w / 2 - t.px) * ease(9); t.py += (h * 0.46 - t.py) * ease(9); scale = size * (1.1 + (1 - (1 - out) ** 3) * 1.9); }
        else if (held && ui) { t.px += (ui.x - t.px) * ease(12); t.py += (ui.y - size * 1.02 - t.py) * ease(12); thread(ui.x, ui.y, t.px, t.py + size * 0.4, 2.4, 0.9); }
        else {
          if (t.hang) t.state = swing(t.state, dt, Math.max(120, t.y * h));
          const x = t.x * w + (t.hang ? Math.sin(t.state.angle) * t.y * h * 0.5 : 0), y = t.y * h + Math.sin(now / 1500 + i * 1.7) * 3;
          t.px = HUB.x * w + (x - HUB.x * w) * far; t.py = HUB.y * h + (y - HUB.y * h) * far; turn = t.hang ? -t.state.angle * 0.5 : 0;
          if (t.hang) thread(t.x * w, 0, t.px, t.py - size * 0.46, 1.2, 0.55 * seen);
          if (lit && ui) thread(ui.x, ui.y, t.px, t.py, 1.2, 0.55);
        }
        g.save(); g.globalAlpha = seen * (busy && !lit && !held && !mine ? 0.55 : 1); g.translate(t.px, t.py); g.rotate(turn);
        g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 22; g.shadowOffsetY = 12; g.drawImage(t.face, -scale / 2, -scale / 2, scale, scale); g.restore();
      });
      if (ui && hand) {
        fist += ((ui.grabbed ? 1 : 0) - fist) * ease(16); const r = (22 - fist * 9) * hand.near;
        g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.arc(ui.x, ui.y, r, 0, 7); g.stroke();
        g.fillStyle = `rgba(255,255,255,${0.9 - fist * 0.1})`; g.beginPath(); g.arc(ui.x, ui.y, 3.5 + fist * (r - 6), 0, 7); g.fill();
      }
      return tiles.map(t => ({ id: t.id, name: t.name, x: t.px, y: t.py, size, seen: flying?.id === t.id || ui?.grabbed === t.id ? 0 : clamp((grow - 0.62) * 3), lift: t.lift }));
    },
  };
}
