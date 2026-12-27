import * as THREE from 'three';

/** Where the web is centred, as a share of the screen. */
export const HUB = { x: 0.5, y: 0.455 };
const SPOKES = 27, TURNS = 13, STEPS = 20, LOOSE = 64;

const random = (seed: number) => { let s = seed; return () => (s = (s * 48271) % 2147483647) / 2147483647; };

/** Everything the web reacts to. Positions are in the scene's pixels. */
export type Forces = {
  grow: number; now: number; opened: number;
  touch: THREE.Vector3; touching: number;          // the hand near the silk
  hold: THREE.Vector3; pull: THREE.Vector3;        // an app being pulled out of it
  ripple: THREE.Vector3; rippled: number;          // where one was pulled free, and how long ago
  shotFrom: THREE.Vector3; shot: number; tail: number; // the strand from the wrist
};

const vertex = /* glsl */`
  attribute vec3 a, b; attribute vec4 about; attribute vec2 out2;
  uniform vec3 hub, touch, hold, pull, ripple, shotFrom; uniform float grow, time, opened, touching, rippled, shot, tail, ratio, depth;
  uniform vec2 screen;
  varying float vAlong, vAcross, vLong, vWide, vLight, vWarm;
  const float PI = 3.14159265;

  // out from the hub (0 to 1), then what the air, the shot and the hand do to it
  vec3 sway(vec3 p, float r, float seed) {
    float middle = sin(PI * clamp(r, 0.0, 1.0));
    p.z += middle * (sin(time * 0.9 + seed * 6.283 + r * 5.0) * 5.0);
    p.xy += middle * 1.3 * vec2(sin(time * 0.6 + seed * 9.0), cos(time * 0.7 + seed * 7.0));
    p.z += middle * 46.0 * exp(-opened * 4.0) * sin(opened * 27.0 - r * 7.0) * step(0.0, opened);
    vec2 d = p.xy - touch.xy; float near = touching * exp(-dot(d, d) / (2.0 * 120.0 * 120.0));
    p.z += near * 46.0; p.xy -= d * near * 0.13;
    d = p.xy - hold.xy; p += pull * 0.6 * exp(-dot(d, d) / (2.0 * 210.0 * 210.0));
    float far = length(p.xy - ripple.xy);
    p.z += 60.0 * middle * sin(far * 0.03 - rippled * 24.0) * exp(-rippled * 3.4) * exp(-far / 520.0);
    return p;
  }
  void main() {
    float ra = about.x, rb = about.y, seed = about.z, kind = about.w;
    vec3 p = a, q = b; float shown = 1.0;
    if (kind < 1.5) {
      float k = 1.0 - pow(1.0 - clamp(grow * 1.35 - fract(seed * 7.0) * 0.16, 0.0, 1.0), 3.0);
      p = hub + (p - hub) * k; q = hub + (q - hub) * k;
      p = sway(p, ra, seed); q = sway(q, rb, seed);
      if (kind > 0.5) shown = smoothstep(0.0, 0.16, grow * 1.3 - 0.22 - ra * 0.85); // threads follow the spokes out
    } else if (kind > 2.5) { shown = 1.0; // a loose thread: ra is its weight, rb its light
    } else { // the shot itself: ra and rb run along it
      float u = clamp(ra, tail, shot), v = clamp(rb, tail, shot); vec3 way = hub - shotFrom;
      float slack = sin(PI * u) * 15.0 * (1.15 - shot), slack2 = sin(PI * v) * 15.0 * (1.15 - shot);
      p = shotFrom + way * u + vec3(sin(u * 13.0 - time * 44.0) * slack * 0.5, -slack, 0.0);
      q = shotFrom + way * v + vec3(sin(v * 13.0 - time * 44.0) * slack2 * 0.5, -slack2, 0.0);
      shown = step(0.0001, abs(v - u));
    }
    vec4 pv = viewMatrix * vec4(p, 1.0), qv = viewMatrix * vec4(q, 1.0), pc = projectionMatrix * pv, qc = projectionMatrix * qv;
    vec2 ps = pc.xy / pc.w * screen * 0.5, qs = qc.xy / qc.w * screen * 0.5, along = qs - ps; float len = length(along);
    along = len > 0.001 ? along / len : vec2(1.0, 0.0); vec2 across = vec2(-along.y, along.x);

    // Silk shines where light runs across it, so highlights travel along the strands.
    vec3 t = normalize(qv.xyz - pv.xyz + 1e-5), eye = normalize(-(pv.xyz + qv.xyz));
    vec3 h1 = normalize(normalize(vec3(-0.55, 0.75, 0.45)) + eye), h2 = normalize(normalize(vec3(0.8, 0.1, 0.5)) + eye);
    float s1 = pow(max(0.0, sqrt(1.0 - pow(dot(t, h1), 2.0))), 60.0), s2 = pow(max(0.0, sqrt(1.0 - pow(dot(t, h2), 2.0))), 90.0);
    float glint = pow(0.5 + 0.5 * sin(time * 0.8 + seed * 40.0 + ra * 9.0), 6.0);
    float heavy = kind < 0.5 ? 1.0 : kind < 1.5 ? 0.62 : kind < 2.5 ? 2.6 : ra;
    vLight = shown * (kind < 0.5 ? 0.30 : kind < 1.5 ? 0.17 : kind < 2.5 ? 0.95 : rb) + shown * (s1 * 0.62 + s2 * 0.34) * (0.55 + glint * 0.6);
    vWarm = s2 / (s1 + s2 + 0.25);

    float size = depth / -mix(pv.z, qv.z, out2.x); // nearer strands are thicker
    vWide = max(0.42, heavy * size * 0.86) * ratio; vLong = len;
    float room = vWide + 4.5 * ratio;
    vec2 at = mix(ps, qs, out2.x) + across * out2.y * room + along * (out2.x * 2.0 - 1.0) * room;
    vAlong = out2.x * len + (out2.x * 2.0 - 1.0) * room; vAcross = out2.y * room;
    vec4 c = mix(pc, qc, out2.x);
    gl_Position = vec4(at / (screen * 0.5) * c.w, c.z, c.w);
  }`;
const fragment = /* glsl */`
  uniform float ratio; varying float vAlong, vAcross, vLong, vWide, vLight, vWarm;
  void main() {
    float beyond = max(max(-vAlong, vAlong - vLong), 0.0), d = length(vec2(beyond, vAcross));
    float core = 1.0 - smoothstep(vWide - 0.65 * ratio, vWide + 0.65 * ratio, d);
    float haze = exp(-d * d / (7.0 * ratio * ratio)) * 0.16;
    float light = min(1.0, vLight * max(core, haze));
    vec3 tone = mix(vec3(0.86, 0.91, 1.0), vec3(1.0, 0.93, 0.86), vWarm);
    gl_FragColor = vec4(tone * light, light);
  }`;

const dewVertex = /* glsl */`
  attribute vec3 at; attribute vec3 about; attribute vec2 out2; uniform vec3 hub, touch, hold, pull; uniform float grow, time, opened, touching, ratio, depth; uniform vec2 screen;
  varying vec2 vAt; varying float vShown;
  void main() {
    float r = about.x, seed = about.y, middle = sin(3.14159 * r); vec3 p = at;
    p.z += middle * sin(time * 0.9 + seed * 6.283 + r * 5.0) * 5.0 + middle * 46.0 * exp(-opened * 4.0) * sin(opened * 27.0 - r * 7.0);
    vec2 d = p.xy - touch.xy; float near = touching * exp(-dot(d, d) / 28800.0); p.z += near * 46.0; p.xy -= d * near * 0.13;
    d = p.xy - hold.xy; p += pull * 0.6 * exp(-dot(d, d) / 88200.0);
    vec4 v = viewMatrix * vec4(p, 1.0), c = projectionMatrix * v; float size = about.z * depth / -v.z * ratio;
    vShown = smoothstep(0.86, 1.0, grow) * (0.62 + 0.38 * sin(time * 1.1 + seed * 50.0)); vAt = out2;
    gl_Position = vec4(c.xy + out2 * size / (screen * 0.5) * c.w, c.zw);
  }`;
const dewFragment = /* glsl */`
  varying vec2 vAt; varying float vShown;
  void main() {
    float d = dot(vAt, vAt); if (d > 1.0) discard;
    vec3 n = vec3(vAt, sqrt(1.0 - d));
    float rim = pow(1.0 - n.z, 1.6), spark = pow(max(0.0, dot(n, normalize(vec3(-0.45, 0.6, 0.66)))), 38.0), lens = smoothstep(0.35, -0.9, vAt.y) * 0.4;
    float light = clamp(rim * 0.4 + spark * 1.5 + lens, 0.0, 1.0) * vShown * smoothstep(1.0, 0.8, d);
    gl_FragColor = vec4(vec3(0.9, 0.95, 1.0) * light, light);
  }`;

/** An orb web: spokes, one long spiral that sags between them, a tight hub and a little dew. Its motion is worked out on the graphics chip. */
export class Silk {
  readonly object = new THREE.Group();
  private threads = new THREE.InstancedBufferGeometry();
  private drops = new THREE.InstancedBufferGeometry();
  private loose = new THREE.InstancedBufferGeometry();
  private spare = { a: new Float32Array(LOOSE * 3), b: new Float32Array(LOOSE * 3), about: new Float32Array(LOOSE * 4) };
  private uniforms = {
    hub: { value: new THREE.Vector3() }, touch: { value: new THREE.Vector3() }, hold: { value: new THREE.Vector3() }, pull: { value: new THREE.Vector3() },
    ripple: { value: new THREE.Vector3() }, shotFrom: { value: new THREE.Vector3() }, screen: { value: new THREE.Vector2() },
    grow: { value: 0 }, time: { value: 0 }, opened: { value: 9 }, touching: { value: 0 }, rippled: { value: 9 }, shot: { value: 0 }, tail: { value: 0 }, ratio: { value: 1 }, depth: { value: 1 },
  };
  readonly hub = this.uniforms.hub.value;
  /** Points along the web's middle rings, to tie apps to. */
  anchors: THREE.Vector3[] = [];

  constructor() {
    const look = { uniforms: this.uniforms, transparent: true, depthWrite: false, depthTest: false, premultipliedAlpha: true,
      // Crossing strands keep the brighter of the two instead of piling up into blobs.
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const;
    const quad = (g: THREE.InstancedBufferGeometry, x0: number) => {
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(12).fill(0), 3)); // three.js expects one; the shader doesn't use it
      g.setAttribute('out2', new THREE.Float32BufferAttribute([x0, -1, 1, -1, 1, 1, x0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
    };
    quad(this.threads, 0); quad(this.drops, -1); quad(this.loose, 0);
    for (const [name, values] of Object.entries(this.spare)) this.loose.setAttribute(name, new THREE.InstancedBufferAttribute(values, values.length / LOOSE).setUsage(THREE.DynamicDrawUsage));
    this.loose.instanceCount = 0;
    const threads = new THREE.Mesh(this.threads, new THREE.ShaderMaterial({ ...look, vertexShader: vertex, fragmentShader: fragment }));
    const drops = new THREE.Mesh(this.drops, new THREE.ShaderMaterial({ ...look, vertexShader: dewVertex, fragmentShader: dewFragment }));
    const loose = new THREE.Mesh(this.loose, threads.material);
    threads.frustumCulled = drops.frustumCulled = loose.frustumCulled = false; threads.renderOrder = -10; drops.renderOrder = -9; loose.renderOrder = -8;
    this.object.add(threads, drops, loose);
  }

  /** Spins a web for this screen. */
  fit(w: number, h: number, ratio: number, depth: number) {
    const roll = random(20), hub = this.hub.set((HUB.x - 0.5) * w, (0.5 - HUB.y) * h, -h * 0.3);
    this.uniforms.screen.value.set(w * ratio, h * ratio); this.uniforms.ratio.value = ratio; this.uniforms.depth.value = depth;
    const spokes = Array.from({ length: SPOKES }, (_, i) => {
      const angle = ((i + (roll() - 0.5) * 0.42) / SPOKES) * Math.PI * 2, x = Math.cos(angle), y = Math.sin(angle);
      // Out to a little past the edge of the screen.
      const reach = Math.min(Math.abs(((x > 0 ? w : -w) * 0.54 - hub.x) / (x || 1e-6)), Math.abs(((y > 0 ? h : -h) * 0.56 - hub.y) / (y || 1e-6)));
      return { x: x * reach, y: y * reach, seed: roll() };
    });
    const at = (i: number, r: number) => {
      const s = spokes[((i % SPOKES) + SPOKES) % SPOKES];
      return new THREE.Vector3(hub.x + s.x * r, hub.y + s.y * r, hub.z * (1 - r) ** 1.55);
    };
    const a: number[] = [], b: number[] = [], about: number[] = [];
    const add = (p: THREE.Vector3, q: THREE.Vector3, ra: number, rb: number, seed: number, kind: number) => { a.push(p.x, p.y, p.z); b.push(q.x, q.y, q.z); about.push(ra, rb, seed, kind); };
    spokes.forEach((s, i) => { for (let k = 0; k < STEPS; k++) add(at(i, k / STEPS), at(i, (k + 1) / STEPS), k / STEPS, (k + 1) / STEPS, s.seed, 0); });

    const arc = (i: number, r1: number, r2: number, sag: number, pieces: number) => {
      const p = at(i, r1), q = at(i + 1, r2), middle = p.clone().add(q).multiplyScalar(0.5).lerp(hub, sag), seed = roll();
      let last = p;
      for (let k = 1; k <= pieces; k++) {
        const t = k / pieces, u = 1 - t, next = new THREE.Vector3().addScaledVector(p, u * u).addScaledVector(middle, 2 * u * t).addScaledVector(q, t * t);
        add(last, next, r1 + (r2 - r1) * (k - 1) / pieces, r1 + (r2 - r1) * t, seed, 1); last = next;
      }
    };
    for (const r of [0.012, 0.022, 0.034, 0.047]) for (let i = 0; i < SPOKES; i++) arc(i, r, r, 0.02, 1);
    const turnAt = (m: number) => 0.085 + 0.83 * (m / (TURNS * SPOKES)) ** 1.12;
    for (let m = 0; m < TURNS * SPOKES; m++) if (roll() > 0.018) arc(m, turnAt(m), turnAt(m + 1), 0.055 + roll() * 0.035, 7); // here and there a thread is missing
    for (let k = 0; k < 28; k++) add(hub, hub, k / 28, (k + 1) / 28, 0.5, 2);
    const set = (g: THREE.InstancedBufferGeometry, name: string, values: number[], n: number) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(values), n));
    set(this.threads, 'a', a, 3); set(this.threads, 'b', b, 3); set(this.threads, 'about', about, 4); this.threads.instanceCount = about.length / 4;

    const drop: number[] = [], dew: number[] = [];
    for (let k = 0; k < 64; k++) { const m = Math.floor((0.12 + roll() * 0.86) * TURNS * SPOKES), r = turnAt(m), p = at(m, r); drop.push(p.x, p.y, p.z); dew.push(r, roll(), 1.1 + roll() ** 3 * 2.4); }
    set(this.drops, 'at', drop, 3); set(this.drops, 'about', dew, 3); this.drops.instanceCount = dew.length / 3;
    this.anchors = spokes.flatMap((_, i) => [at(i, 0.52), at(i, 0.66)]);
  }

  /** Threads drawn afresh every frame: what holds the apps, and what the hand holds. Weight, then light. */
  tie(list: [THREE.Vector3, THREE.Vector3, number, number][]) {
    const n = Math.min(LOOSE, list.length), { a, b, about } = this.spare;
    for (let i = 0; i < n; i++) { const [p, q, weight, light] = list[i]; p.toArray(a, i * 3); q.toArray(b, i * 3); about.set([weight, light, (i * 0.37) % 1, 3], i * 4); }
    this.loose.instanceCount = n;
    for (const name of ['a', 'b', 'about']) this.loose.getAttribute(name).needsUpdate = true;
  }

  update(f: Forces) {
    const u = this.uniforms;
    u.grow.value = f.grow; u.time.value = (f.now / 1000) % 1000; u.opened.value = f.opened; u.touching.value = f.touching; u.rippled.value = f.rippled; u.shot.value = f.shot; u.tail.value = f.tail;
    u.touch.value.copy(f.touch); u.hold.value.copy(f.hold); u.pull.value.copy(f.pull); u.ripple.value.copy(f.ripple); u.shotFrom.value.copy(f.shotFrom);
    this.object.visible = f.grow > 0 || f.shot > f.tail || this.loose.instanceCount > 0;
  }
}
