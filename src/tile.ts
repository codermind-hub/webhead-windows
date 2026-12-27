import * as THREE from 'three';

export const FACE = '"Geist Variable", "Segoe UI Variable Text", "Segoe UI", sans-serif';
type G = CanvasRenderingContext2D;
const SIZE = 512;

export function sheet(w: number, h: number, paint: (g: G) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d')!);
  return c;
}
/** Apple-like continuous corners: how far the edge is from the middle in a given direction, for a tile of width 1. */
const edge = (angle: number, power = 4.8) => 0.5 * (Math.abs(Math.cos(angle)) ** power + Math.abs(Math.sin(angle)) ** power) ** (-1 / power);
export function outline(g: G, inset = 0, size = SIZE) {
  g.beginPath();
  for (let i = 0; i <= 180; i++) { const a = (i / 180) * Math.PI * 2, r = edge(a) * (size - inset * 2); g.lineTo(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r); }
  g.closePath();
}

/** What an icon is like: its picture without empty margins, whether it brings its own tile, and its main colour. */
export type Look = { art: HTMLCanvasElement; plate: boolean; colour: [number, number, number]; border: string };
export function study(image: CanvasImageSource): Look {
  const n = 256, c = sheet(n, n, g => g.drawImage(image, 0, 0, n, n)), px = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, n, n).data;
  let x0 = n, y0 = n, x1 = -1, y1 = -1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (px[(y * n + x) * 4 + 3] > 24) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) { x0 = y0 = 0; x1 = y1 = n - 1; }
  const w = x1 - x0 + 1, h = y1 - y0 + 1, sum = [0, 0, 0], rim = [0, 0, 0]; let solid = 0, weight = 0, rims = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = (y * n + x) * 4, alpha = px[i + 3] / 255;
    if (alpha > 0.75) solid++;
    const most = Math.max(px[i], px[i + 1], px[i + 2]), least = Math.min(px[i], px[i + 1], px[i + 2]), much = ((most - least) / 255) ** 1.4 * alpha;
    for (let k = 0; k < 3; k++) sum[k] += px[i + k] * much;
    weight += much;
    const near = Math.min(x - x0, x1 - x, y - y0, y1 - y) / Math.min(w, h);
    if (near > 0.035 && near < 0.07 && alpha > 0.95) { for (let k = 0; k < 3; k++) rim[k] += px[i + k]; rims++; }
  }
  const plate = solid / (w * h) > 0.86 && Math.abs(w / h - 1) < 0.08; // a circle covers 0.79 of its square
  const colour = (weight > w * h * 0.012 ? sum.map(v => v / weight) : [150, 164, 196]) as [number, number, number];
  const fit = plate ? SIZE * 1.03 : SIZE, k = fit / Math.max(w, h);
  return {
    plate, colour, border: `rgb(${rim.map(v => Math.round(v / Math.max(1, rims))).join()})`,
    art: sheet(SIZE, SIZE, g => { g.imageSmoothingQuality = 'high'; g.drawImage(image, x0 / n * width(image), y0 / n * height(image), w / n * width(image), h / n * height(image), (SIZE - w * k) / 2, (SIZE - h * k) / 2, w * k, h * k); }),
  };
}
const width = (i: CanvasImageSource) => (i as HTMLImageElement).naturalWidth || (i as HTMLCanvasElement).width;
const height = (i: CanvasImageSource) => (i as HTMLImageElement).naturalHeight || (i as HTMLCanvasElement).height;

/** A stand-in for an app without an icon: its first letter. */
export const letter = (name: string): Look => ({
  plate: false, colour: [150, 164, 196], border: '#000',
  art: sheet(SIZE, SIZE, g => { g.fillStyle = '#fff'; g.font = `600 430px ${FACE}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText([...name][0]?.toUpperCase() ?? '', 256, 276); }),
});

/** How much of the tile a loose icon takes up. */
const ICON = 0.64;
/** The front of a tile: smoked glass lit from inside by the app's colour, or the app's own picture, edge to edge. */
export function paintFront(g: G, look: Look) {
  const [r, gr, b] = look.colour, tint = (a: number) => `rgba(${r | 0},${gr | 0},${b | 0},${a})`;
  const fill = (style: string | CanvasGradient) => { g.fillStyle = style; g.fillRect(0, 0, SIZE, SIZE); };
  const down = (...stops: [number, string][]) => { const f = g.createLinearGradient(0, 0, 0, SIZE); stops.forEach(s => f.addColorStop(...s)); return f; };
  const spot = (x: number, y: number, size: number, ...stops: [number, string][]) => { const f = g.createRadialGradient(x, y, 0, x, y, size); stops.forEach(s => f.addColorStop(...s)); return f; };
  if (look.plate) {
    fill(look.border); g.drawImage(look.art, 0, 0);
    fill(down([0, 'rgba(255,255,255,.12)'], [0.4, 'rgba(255,255,255,0)'], [0.7, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.24)']));
  } else {
    fill(down([0, '#30333d'], [0.45, '#1a1c23'], [1, '#0c0d11']));
    fill(spot(256, 372, 330, [0, tint(0.5)], [0.45, tint(0.19)], [1, tint(0)]));
    fill(spot(140, 20, 380, [0, 'rgba(255,255,255,.17)'], [1, 'rgba(255,255,255,0)']));
    const place = SIZE * ICON, at = (SIZE - place) / 2;
    g.save(); g.globalAlpha = 0.6; g.filter = 'brightness(0) blur(15px)'; g.drawImage(look.art, at, at + 17, place, place); g.restore();
    g.save(); g.globalAlpha = 0.34; g.globalCompositeOperation = 'lighter'; g.filter = 'blur(36px)'; g.drawImage(look.art, at, at, place, place); g.restore();
  }
  // A fine lit edge, brightest where the light comes from.
  outline(g, 4); g.lineWidth = 3.4; g.strokeStyle = down([0, 'rgba(255,255,255,.6)'], [0.32, 'rgba(255,255,255,.17)'], [0.75, 'rgba(255,255,255,.06)'], [1, 'rgba(255,255,255,.22)']); g.stroke();
}
/** The whole tile as one flat picture, for the simple drawing and for setup. */
export const flatTile = (look: Look) => sheet(SIZE, SIZE, g => {
  outline(g, 1); g.clip(); paintFront(g, look);
  if (!look.plate) g.drawImage(look.art, SIZE * (1 - ICON) / 2, SIZE * (1 - ICON) / 2, SIZE * ICON, SIZE * ICON);
});

/** Turns an icon's outline into relief, so its edges catch the light like cut glass. */
function relief(art: HTMLCanvasElement) {
  const n = 256, soft = sheet(n, n, g => { for (const [b, a] of [[1.6, 0.5], [5, 0.5]] as const) { g.filter = `blur(${b}px)`; g.globalAlpha = a; g.globalCompositeOperation = 'lighter'; g.drawImage(art, 0, 0, n, n); } });
  const a = soft.getContext('2d')!.getImageData(0, 0, n, n).data, at = (x: number, y: number) => a[(Math.min(n - 1, Math.max(0, y)) * n + Math.min(n - 1, Math.max(0, x))) * 4 + 3] / 255;
  return sheet(n, n, g => {
    const out = g.createImageData(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * -3.4, dy = (at(x, y + 1) - at(x, y - 1)) * 3.4, l = Math.hypot(dx, dy, 1), i = (y * n + x) * 4;
      out.data[i] = (dx / l * 0.5 + 0.5) * 255; out.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; out.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[i + 3] = 255;
    }
    g.putImageData(out, 0, 0);
  });
}

/** A solid pebble of glass: slightly domed, with a rolled edge. */
function pebble() {
  const around = 112, deep = 0.15, roll = 0.055, dome = 0.026, rings: [number, number][] = [];
  for (const r of [0.0001, 0.25, 0.5, 0.7, 0.84, 0.93]) rings.push([r * (1 - roll * 2), deep / 2 + dome * (1 - r ** 3)]);
  for (let k = 0; k <= 7; k++) { const a = (k / 7) * Math.PI / 2; rings.push([1 - roll * 2 * (1 - Math.sin(a)), deep / 2 - roll * (1 - Math.cos(a))]); }
  for (let k = 0; k <= 4; k++) { const a = (k / 4) * Math.PI / 2; rings.push([1 - roll * 2 * (1 - Math.cos(a)), -deep / 2 + roll * (1 - Math.sin(a))]); }
  const at: number[] = [], uv: number[] = [], index: number[] = [];
  rings.forEach(([size, z], j) => { for (let i = 0; i < around; i++) { const a = (i / around) * Math.PI * 2, r = edge(a) * size, x = Math.cos(a) * r, y = Math.sin(a) * r; at.push(x, y, z); uv.push(x * 0.995 + 0.5, y * 0.995 + 0.5);
    if (j) { const p = (j - 1) * around + i, q = (j - 1) * around + (i + 1) % around, s = p + around, t = q + around; index.push(p, s, q, q, s, t); } } });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
  return g;
}

const texture = (c: HTMLCanvasElement, colour = true) => { const t = new THREE.CanvasTexture(c); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
let shape: THREE.BufferGeometry | null = null, square: THREE.BufferGeometry | null = null, shade: THREE.Texture | null = null, glow: THREE.Texture | null = null;

export type Mood = { lit: boolean; held: boolean; quiet: boolean; seen: number; leanX: number; leanY: number };

/** One app: a glass tile with its icon standing on it, a shadow behind and a glow that wakes when it is aimed at. */
export function makeTile(look: Look) {
  shape ??= pebble(); square ??= new THREE.PlaneGeometry(1, 1);
  shade ??= texture(sheet(256, 256, g => { g.filter = 'blur(17px)'; g.fillStyle = '#000'; g.translate(128, 128); g.scale(0.6, 0.6); g.translate(-128, -128); outline(g, 0, 256); g.fill(); }));
  glow ??= texture(sheet(256, 256, g => { const f = g.createRadialGradient(128, 128, 0, 128, 128, 128); for (const [t, a] of [[0, 1], [0.3, 0.62], [0.55, 0.25], [0.8, 0.05], [1, 0]] as const) f.addColorStop(t, `rgba(255,255,255,${a})`); g.fillStyle = f; g.fillRect(0, 0, 256, 256); }));
  const group = new THREE.Group(), card = new THREE.Group(), front = texture(sheet(SIZE, SIZE, g => paintFront(g, look)));
  const flat = (map: THREE.Texture, size: number, order: number, colour = '#fff') => {
    const m = new THREE.Mesh(square!, new THREE.MeshBasicMaterial({ map, color: colour, transparent: true, depthWrite: false, toneMapped: false })); m.scale.setScalar(size); m.renderOrder = order; return m;
  };
  const shadow = flat(shade, 1.86, 1), aura = flat(glow, 3.1, 0, `rgb(${look.colour.map(v => Math.round(v)).join()})`);
  const glass = new THREE.Mesh(shape, new THREE.MeshPhysicalMaterial({
    map: front, emissiveMap: front, emissive: '#fff', emissiveIntensity: look.plate ? 0.6 : 0.46, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.09, transparent: true, toneMapped: false,
  }));
  glass.renderOrder = 2; card.add(glass);
  const solid: THREE.MeshPhysicalMaterial[] = [glass.material];
  if (!look.plate) {
    const art = texture(look.art), icon = new THREE.Mesh(square, new THREE.MeshPhysicalMaterial({
      map: art, emissiveMap: art, emissive: '#fff', emissiveIntensity: 0.6, normalMap: texture(relief(look.art), false), roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.16, transparent: true, depthWrite: false, toneMapped: false,
    }));
    icon.scale.setScalar(ICON); icon.position.z = 0.15; icon.renderOrder = 3; card.add(icon); solid.push(icon.material);
  }
  group.add(aura, shadow, card);

  let lift = 0, speed = 0, quiet = 0, leanX = 0, leanY = 0;
  return {
    group, colour: look.colour,
    /** How raised it is, from 0 to 1. */
    get lift() { return lift; },
    animate(now: number, dt: number, mood: Mood) {
      speed += (((mood.lit || mood.held ? 1 : 0) - lift) * 150 - speed * 19) * dt; lift += speed * dt; // a firm spring
      const k = 1 - Math.exp(-dt * 9);
      quiet += ((mood.quiet ? 1 : 0) - quiet) * k; leanX += (mood.leanX - leanX) * k; leanY += (mood.leanY - leanY) * k;
      card.scale.setScalar(1 + lift * 0.13); card.position.z = lift * 0.3;
      card.rotation.set(leanY * 0.42 * (0.4 + lift), leanX * 0.42 * (0.4 + lift), 0); // turns towards the hand, so the light slides across
      shadow.position.set(0.03, -0.1 - lift * 0.1, -0.16); shadow.material.opacity = (0.72 - lift * 0.14) * mood.seen;
      aura.position.z = -0.24; aura.material.opacity = (0.05 + lift * 0.3 + (mood.held ? 0.1 : 0)) * mood.seen * (1 - quiet * 0.6);
      for (const m of solid) { m.opacity = mood.seen; m.color.setScalar(1 - quiet * 0.42); m.emissive.setScalar(1 - quiet * 0.42); }
    },
    dispose() { group.traverse(o => { if (!(o instanceof THREE.Mesh)) return; const m = o.material as THREE.MeshPhysicalMaterial; for (const t of [m.map, m.normalMap]) if (t && t !== shade && t !== glow) t.dispose(); m.dispose(); }); },
  };
}
export type Tile = ReturnType<typeof makeTile>;
