import * as THREE from 'three';
import { Glove, loadGlove, studio } from './glove3d';
import type { Slot } from './layout';
import { HUB, Silk } from './silk';
import { Swing, swing } from './swing';
import { Look, Tile, letter, makeTile } from './tile';
import type { Web } from './web';

export type Pointer = { hover: string | null; grabbed: string | null; x: number; y: number } | null;
/** The tracked hand: 21 points in the wearer's own view, which hand it is, and how near (1 is the usual distance). */
export type HandView = { joints: number[]; side: 'Left' | 'Right'; near: number } | null;
/** Where an app is on the screen. `seen` runs from 0 to 1 as it appears. */
export type Placed = { id: string; name: string; x: number; y: number; size: number; seen: number; lift: number };
/** Something that can draw the web. There is a 3D one and a simple one. */
export interface Scene {
  setApps(slots: Slot[]): void;
  frame(web: Web, now: number, pointer: Pointer, hand: HandView): Placed[];
  /** The app flies out at the viewer; null cancels. */
  burst(id: string | null, now: number): void;
  ready: Promise<unknown>;
}
export type Looks = Map<string, Look>;
/** How long an app takes to fly out, and how long the shot takes to land, in ms. */
export const BURST = 460, SHOT = 120;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const settle = (p: number) => 1 - (1 - clamp(p)) ** 3;
/** Arrives a little too far and comes back. */
const land = (p: number) => { const q = clamp(p) - 1; return 1 + 2.1 * q ** 3 + 1.1 * q ** 2; };
/** How grown the web is: it starts once the shot has landed. */
export const grown = (web: Web, now: number) => { const a = web.amount(now); return web.open ? Math.min(a, clamp((web.since(now) * 1000 - SHOT * 0.8) / 560)) : a; };

export function createScene(canvas: HTMLCanvasElement, looks: Looks): Scene {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  // Until something is drawn, three.js clears to solid black. On a layer over the desktop that blacks out the screen.
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; // for the glove; the icons keep their exact colours
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 10, 10000);
  studio(renderer, scene);
  const silk = new Silk(); scene.add(silk.object);

  type Hung = Slot & { tile: Tile; at: THREE.Vector3; state: Swing };
  let tiles: Hung[] = [], flying: { id: string; at: number } | null = null, w = 0, h = 0, depth = 1, last = 0, wasOpen = false;
  let ripple = -1e9; const rippleAt = new THREE.Vector3(), aim = { x: 0, y: 0 }, touch = new THREE.Vector3(), shotFrom = new THREE.Vector3(); let touching = 0;
  const nowhere = new THREE.Vector3(1e5, 1e5, 0), still = new THREE.Vector3();

  const gloves = new Map<string, Glove>(), shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, depthWrite: false, depthTest: false, opacity: 0 }));
  { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, f = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [t, a] of [[0, 0.8], [0.4, 0.5], [0.75, 0.12], [1, 0]] as const) f.addColorStop(t, `rgba(0,0,0,${a})`); g.fillStyle = f; g.fillRect(0, 0, 128, 128); shadow.material.map = new THREE.CanvasTexture(c); }
  shadow.renderOrder = 9; shadow.visible = false; scene.add(shadow);
  const ready = Promise.all((['Right', 'Left'] as const).map(async side => {
    const glove = await loadGlove(side);
    glove.object.visible = false; glove.mesh.renderOrder = 10;
    glove.mesh.onBeforeRender = () => renderer.clearDepth(); // the hand is always in front
    scene.add(glove.object); gloves.set(side, glove);
  })).catch(e => console.warn('[glove]', e));

  const ray = new THREE.Vector3();
  /** The point at depth z that appears at x, y on the screen. */
  const under = (x: number, y: number, z: number) => {
    ray.set(x / w * 2 - 1, 1 - y / h * 2, 0.5).unproject(camera).sub(camera.position);
    return new THREE.Vector3().copy(camera.position).addScaledVector(ray, (z - camera.position.z) / ray.z);
  };
  const flat = (x: number, y: number, z = 0) => new THREE.Vector3((x - 0.5) * w, (0.5 - y) * h, z);

  function frame(web: Web, now: number, ui: Pointer, hand: HandView): Placed[] {
    const dt = Math.min(Math.max(now - last, 0) / 1000, 0.05), ease = (speed: number) => 1 - Math.exp(-dt * speed), since = web.since(now);
    last = now;
    if (w !== innerWidth || h !== innerHeight) {
      w = innerWidth; h = innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; depth = h / 2 / Math.tan(THREE.MathUtils.degToRad(20)); // 1 unit is 1 pixel at depth 0
      camera.position.set(0, 0, depth); camera.updateProjectionMatrix();
      silk.fit(w, h, renderer.getPixelRatio(), depth);
    }
    const grow = grown(web, now), size = Math.min(w, h) * 0.148, out = flying ? clamp((now - flying.at) / BURST) : 0;

    // The view shifts a little with the hand, which gives the web its depth.
    aim.x += ((ui ? ui.x / w - 0.5 : 0) - aim.x) * ease(5); aim.y += ((ui ? ui.y / h - 0.5 : 0) - aim.y) * ease(5);
    camera.position.set(aim.x * w * 0.05, -aim.y * h * 0.05, depth); camera.lookAt(0, 0, -h * 0.12); camera.updateMatrixWorld();
    if (web.open && !wasOpen) { // the shot leaves from the wrist
      tiles.forEach((t, i) => { t.state = { angle: (i % 2 ? 1 : -1) * 0.13, speed: 0 }; });
      shotFrom.copy(under(web.origin.x * w, web.origin.y * h + h * 0.06, 260));
    }
    wasOpen = web.open;

    const ties: [THREE.Vector3, THREE.Vector3, number, number][] = [], palm = ui && under(ui.x, ui.y, 60), busy = !!(ui?.hover || ui?.grabbed);
    let hold = nowhere, pull = still;
    tiles.forEach((t, i) => {
      const { group } = t.tile, held = ui?.grabbed === t.id, lit = ui?.hover === t.id && !held, home = flat(t.x, t.y, t.hang ? 16 : 34);
      const come = web.open ? clamp((grow - 0.3 - i * 0.035) / 0.46) : clamp((grow - 0.1) / 0.8), seen = t.id === flying?.id ? 1 - out ** 2.2 : clamp(come * 2.4);
      if (t.hang) { t.state = swing(t.state, dt, Math.max(120, t.y * h)); home.x += Math.sin(t.state.angle) * t.y * h * 0.5; }
      home.y += Math.sin(now / 1500 + i * 1.7) * 3.2;
      if (t.id === flying?.id) {
        t.at.lerp(new THREE.Vector3(0, h * 0.03, depth * 0.24), ease(9)); group.scale.setScalar(size * (1.08 + settle(out) * 0.75)); group.rotation.set(0, 0, 0);
      } else if (held && palm) {
        // It trails the fist on a taut strand, then catches up, and the web gives way behind it.
        t.at.lerp(under(ui!.x, ui!.y - size * 1.02, 96), ease(12)); group.scale.setScalar(size); group.rotation.z = Math.sin(now / 42) * 0.028;
        hold = home; pull = t.at.clone().sub(home);
        ties.push([palm, t.at.clone().add(new THREE.Vector3(0, -size * 0.42, 0)), 1.9, 0.8], [t.hang ? flat(t.x, -0.02) : home, t.at.clone(), 0.8, 0.4]);
      } else {
        const far = web.open ? land(come) : settle(come);
        t.at.copy(silk.hub).lerp(home, far); group.scale.setScalar(size * (0.35 + 0.65 * far)); group.rotation.set(0, (0.5 - t.x) * 0.5, t.hang ? t.state.angle * 0.5 : 0);
        if (t.hang) ties.push([flat(t.x, -0.02, 8), t.at.clone().add(new THREE.Vector3(Math.sin(t.state.angle) * -size * 0.2, size * 0.46, 0)), 0.9, 0.42 * seen]);
        else for (const near of silk.anchors.map(p => [p, p.distanceTo(home)] as const).sort((p, q) => p[1] - q[1]).slice(0, 3)) ties.push([near[0].clone().sub(silk.hub).multiplyScalar(settle(grow * 1.2)).add(silk.hub), t.at, 0.7, 0.3 * seen]);
        if (lit && palm) ties.push([palm, t.at.clone(), 0.9, 0.5]);
      }
      group.position.copy(t.at); group.visible = seen > 0.004;
      t.tile.animate(now, dt, { lit, held, seen, quiet: busy && !lit && !held && !flying, leanX: ui && lit ? (ui.x - (t.x * w)) / size * 0.5 : Math.sin(now / 1900 + i) * 0.16, leanY: ui && lit ? (ui.y - t.y * h) / size * 0.5 : Math.sin(now / 2300 + i * 2) * 0.12 });
    });

    if (palm) touch.lerp(palm, touching > 0.02 ? ease(16) : 1);
    touching += ((palm && !ui?.grabbed && web.open ? 1 : 0) - touching) * ease(8);
    const landed = clamp(since * 1000 / SHOT), gone = clamp((since - 0.3) / 0.28);
    silk.tie(grow > 0 ? ties : []);
    silk.update({ grow, now, opened: web.open ? Math.max(0, since - SHOT / 1000) : 9, touch, touching, hold, pull, ripple: rippleAt, rippled: Math.min(9, (now - ripple) / 1000), shotFrom, shot: web.open ? landed : 0, tail: web.open ? gone : 0 });

    // ---- The glove ----
    for (const [side, glove] of gloves) glove.object.visible = !!(ui && hand && hand.side === side && web.open);
    const glove = hand && gloves.get(hand.side); shadow.visible = !!glove?.object.visible;
    if (glove && ui && glove.object.visible) {
      const p = hand.joints, points = Array.from({ length: 21 }, (_, i) => new THREE.Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]));
      glove.aim(points); glove.ease(ease(18));
      const z = 230, long = h * 0.09 * hand.near, scale = long * (depth - z) / depth / glove.palm;
      glove.object.scale.setScalar(scale); glove.object.position.copy(under(ui.x, ui.y + long * 0.45, z)) // a little low, so it doesn't cover what it reaches for
       .addScaledVector(glove.centre(), -scale);
      shadow.position.copy(under(ui.x + long * 0.1, ui.y + long * 0.67, 40)); shadow.scale.setScalar(long * 3); shadow.material.opacity = 0.62;
    }
    renderer.render(scene, camera);
    return tiles.map(t => {
      const v = t.at.clone().project(camera), near = depth / (depth - t.at.z), seen = t.id === flying?.id ? 0 : clamp((grow - 0.62) * 3) * (ui?.grabbed === t.id ? 0 : 1);
      return { id: t.id, name: t.name, x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, size: size * near, seen, lift: t.tile.lift };
    });
  }

  return {
    frame, ready,
    burst(id, now) { const t = tiles.find(t => t.id === id); flying = t ? { id: t.id, at: now } : null; if (t) { rippleAt.copy(t.at); ripple = now; } },
    setApps(slots) {
      tiles.forEach(t => { scene.remove(t.tile.group); t.tile.dispose(); });
      tiles = slots.map(slot => { const tile = makeTile(looks.get(slot.id) ?? letter(slot.name)); tile.group.visible = false; scene.add(tile.group); return { ...slot, tile, at: new THREE.Vector3(), state: { angle: 0, speed: 0 } }; });
    },
  };
}
export { HUB };
