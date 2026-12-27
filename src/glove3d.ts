import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const V = (v?: THREE.Vector3) => v ? v.clone() : new THREE.Vector3();
/** Model joints from base to tip, and the tracked points that sit at the same places. */
const DIGITS = [
  { joints: ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'], points: [1, 2, 3, 4] },
  ...(['index', 'middle', 'ring', 'pinky'] as const).map((f, i) => ({
    joints: ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map(j => `${f}-finger-${j}`), points: [5, 6, 7, 8].map(p => p + i * 4),
  })),
];
const PALM = ['wrist', 'index-finger-metacarpal', 'middle-finger-metacarpal', 'ring-finger-metacarpal', 'pinky-finger-metacarpal'];

/** Which way a palm faces, from the wrist and three knuckles. */
function palmTurn(wrist: THREE.Vector3, index: THREE.Vector3, middle: THREE.Vector3, little: THREE.Vector3) {
  const along = V(index).add(middle).add(little).divideScalar(3).sub(wrist).normalize();
  const across = V(index).sub(little); across.addScaledVector(along, -across.dot(along)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, along, V(across).cross(along)));
}

export class Glove {
  readonly object = new THREE.Group();
  readonly mesh: THREE.SkinnedMesh;
  private rest = new Map<string, { bone: THREE.Bone; at: THREE.Vector3; turn: THREE.Quaternion }>();
  private restPalm: THREE.Quaternion;
  private goal = new Map<string, THREE.Quaternion>();
  private now = new Map<string, THREE.Quaternion>();
  /** Wrist to middle knuckle, in the model's metres. */
  readonly palm: number;

  constructor(model: THREE.Object3D) {
    this.object.add(model);
    model.updateMatrixWorld(true);
    let mesh: THREE.SkinnedMesh | null = null;
    model.traverse(o => { if (o instanceof THREE.SkinnedMesh) mesh = o; });
    this.mesh = mesh!;
    this.mesh.frustumCulled = false;
    for (const bone of this.mesh.skeleton.bones) this.rest.set(bone.name, { bone, at: bone.position.clone(), turn: bone.quaternion.clone() });
    this.restPalm = palmTurn(this.at('wrist'), this.at('index-finger-phalanx-proximal'), this.at('middle-finger-phalanx-proximal'), this.at('pinky-finger-phalanx-proximal'));
    this.palm = this.at('wrist').distanceTo(this.at('middle-finger-phalanx-proximal'));
  }
  private at(name: string) { return this.rest.get(name)!.at; }

  /** Turns every joint towards a tracked hand. The model keeps its own proportions, so it never stretches or wobbles. */
  aim(points: THREE.Vector3[]) {
    const palm = palmTurn(points[0], points[5], points[9], points[17]).multiply(this.restPalm.clone().invert());
    for (const j of PALM) this.goal.set(j, palm);
    for (const { joints, points: ids } of DIGITS) {
      let turn = palm;
      for (let i = 0; i < 3; i++) {
        const from = V(this.at(joints[i + 1])).sub(this.at(joints[i])).applyQuaternion(turn).normalize();
        const to = V(points[ids[i + 1]]).sub(points[ids[i]]).normalize();
        turn = new THREE.Quaternion().setFromUnitVectors(from, to).multiply(turn);
        this.goal.set(joints[i], turn);
      }
      this.goal.set(joints[3], turn);
    }
  }

  /** Moves smoothly towards the last aim. `share` is how much of the way to go this frame. */
  ease(share: number) {
    for (const [name, goal] of this.goal) {
      const now = this.now.get(name);
      if (now) now.slerp(goal, share); else this.now.set(name, goal.clone());
    }
    const root = this.at('wrist');
    const place = (name: string, at: THREE.Vector3) => {
      const { bone, turn } = this.rest.get(name)!;
      bone.position.copy(at); bone.quaternion.copy(this.now.get(name)!).multiply(turn);
    };
    const palm = this.now.get('wrist');
    if (!palm) return;
    for (const j of PALM) place(j, V(this.at(j)).sub(root).applyQuaternion(palm));
    for (const { joints } of DIGITS) {
      const at = V(this.at(joints[0])).sub(root).applyQuaternion(palm);
      for (let i = 0; i < 4; i++) {
        place(joints[i], at);
        if (i < 3) at.add(V(this.at(joints[i + 1])).sub(this.at(joints[i])).applyQuaternion(this.now.get(joints[i])!));
      }
    }
  }
  /** The middle of the palm, in the model's metres from the wrist. */
  centre() {
    const palm = this.now.get('wrist') ?? new THREE.Quaternion();
    return V(this.at('index-finger-phalanx-proximal')).add(this.at('pinky-finger-phalanx-proximal')).multiplyScalar(0.5).sub(this.at('wrist')).multiplyScalar(0.62).applyQuaternion(palm);
  }
}

/**
 * Rounds off the model's facets: every triangle becomes four and the corners settle between their neighbours (Loop's scheme).
 * Points that share a place are joined first, which is safe because the glove's picture is mapped by position.
 */
function rounded(from: THREE.BufferGeometry) {
  const pos = from.getAttribute('position'), ji = from.getAttribute('skinIndex'), jw = from.getAttribute('skinWeight'), index = from.getIndex()!;
  type Point = { at: THREE.Vector3; joints: Map<number, number> };
  const points: Point[] = [], place = new Map<string, number>(), same: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const at = new THREE.Vector3().fromBufferAttribute(pos, i), key = at.toArray().map(v => Math.round(v * 1e5)).join();
    if (!place.has(key)) {
      const joints = new Map<number, number>();
      for (let k = 0; k < 4; k++) { const w = jw.getComponent(i, k); if (w > 0) joints.set(ji.getComponent(i, k), (joints.get(ji.getComponent(i, k)) ?? 0) + w); }
      place.set(key, points.push({ at, joints }) - 1);
    }
    same.push(place.get(key)!);
  }
  const faces: number[][] = [];
  for (let i = 0; i < index.count; i += 3) { const f = [0, 1, 2].map(k => same[index.getX(i + k)]); if (new Set(f).size === 3) faces.push(f); }
  const mix = (parts: [Point, number][]): Point => {
    const at = new THREE.Vector3(), joints = new Map<number, number>();
    for (const [p, w] of parts) { at.addScaledVector(p.at, w); for (const [j, v] of p.joints) joints.set(j, (joints.get(j) ?? 0) + v * w); }
    return { at, joints };
  };
  const edges = new Map<string, { a: number; b: number; across: number[]; id: number }>(), near = points.map(() => new Set<number>());
  const edge = (a: number, b: number) => edges.get(a < b ? `${a},${b}` : `${b},${a}`)!;
  for (const f of faces) for (let k = 0; k < 3; k++) {
    const a = f[k], b = f[(k + 1) % 3], key = a < b ? `${a},${b}` : `${b},${a}`;
    if (!edges.has(key)) edges.set(key, { a, b, across: [], id: 0 });
    edges.get(key)!.across.push(f[(k + 2) % 3]); near[a].add(b); near[b].add(a);
  }
  const out = points.map((p, i) => {
    const n = near[i].size, w = n === 3 ? 3 / 16 : 3 / (8 * n);
    return mix([[p, 1 - n * w], ...[...near[i]].map(q => [points[q], w] as [Point, number])]);
  });
  for (const e of edges.values()) e.id = out.push(e.across.length === 2
    ? mix([[points[e.a], 0.375], [points[e.b], 0.375], [points[e.across[0]], 0.125], [points[e.across[1]], 0.125]])
    : mix([[points[e.a], 0.5], [points[e.b], 0.5]])) - 1;
  const made: number[] = [];
  for (const [a, b, c] of faces) { const x = edge(a, b).id, y = edge(b, c).id, z = edge(c, a).id; made.push(a, x, z, b, y, x, c, z, y, x, y, z); }
  const joints = new Uint16Array(out.length * 4), weights = new Float32Array(out.length * 4);
  out.forEach((p, i) => {
    const top = [...p.joints].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((t, [, w]) => t + w, 0) || 1;
    top.forEach(([j, w], k) => { joints[i * 4 + k] = j; weights[i * 4 + k] = w / sum; });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.flatMap(p => p.at.toArray()), 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  g.setIndex(made); g.computeVertexNormals();
  return g;
}

/** How the flat pictures of the glove were framed, in the model's metres. */
const FRAME = { y: -0.028, z: 0.012, half: 0.115 };

/**
 * Wraps the two pictures of the glove, back and palm, around the hand.
 * The dark seams are read from the picture itself: they stand proud of the fabric and shine a little more.
 */
function fabric(back: THREE.Texture, palm: THREE.Texture, mirrored: boolean) {
  const material = new THREE.MeshPhysicalMaterial({ roughness: 0.78, metalness: 0, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color('#c23a34'), transparent: true });
  material.onBeforeCompile = shader => {
    // Which side is which is a value, not code: both hands share one compiled program.
    Object.assign(shader.uniforms, { gloveBack: { value: back }, glovePalm: { value: palm }, gloveTurn: { value: mirrored ? -1 : 1 } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest; varying float vSide; uniform float gloveTurn;')
      .replace('#include <begin_vertex>', 'vec3 transformed = position + normal * 0.0016; vRest = position; vSide = normal.x * gloveTurn;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRest; varying float vSide; uniform sampler2D gloveBack, glovePalm;
        vec3 gloveAt(vec2 at, float soft) {
          return mix(texture2D(glovePalm, vec2(-at.x, at.y) + 0.5, soft).rgb, texture2D(gloveBack, at + 0.5, soft).rgb, smoothstep(-0.12, 0.12, vSide));
        }
        float seamOf(vec3 c) { return 1.0 - smoothstep(0.03, 0.12, c.r); }
        float reliefOf(vec2 at) { vec3 c = gloveAt(at, 0.6); return seamOf(c) + c.r * 1.6; }`)
      .replace('#include <map_fragment>', `
        vec2 gloveUv = vec2(vRest.z - ${FRAME.z.toFixed(4)}, ${FRAME.y.toFixed(4)} - vRest.y) / ${(FRAME.half * 2).toFixed(4)};
        vec3 cloth = gloveAt(gloveUv, 0.0); float seam = seamOf(cloth);
        diffuseColor.rgb = pow(cloth, vec3(1.12, 1.18, 1.18)); // a touch deeper, as thick fabric looks
        if (vRest.y > 0.0765) discard;
        // Fades out towards the arm instead of ending in a cut.
        diffuseColor.a *= smoothstep(0.076, 0.05, vRest.y);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.34, seam);')
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        {
          // Seams and weave as relief, sampled no finer than the screen can show, so they never sparkle.
          vec2 e = max(vec2(1.4 / 1024.0), fwidth(gloveUv) * 0.8);
          vec2 slope = vec2(reliefOf(gloveUv + vec2(e.x, 0.0)) - reliefOf(gloveUv - vec2(e.x, 0.0)), reliefOf(gloveUv + vec2(0.0, e.y)) - reliefOf(gloveUv - vec2(0.0, e.y)));
          vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(gloveUv), s1 = dFdy(gloveUv);
          vec3 a = cross(q1, normal), b = cross(normal, q0), t = a * s0.x + b * s1.x, u = a * s0.y + b * s1.y;
          float size = max(dot(t, t), dot(u, u));
          if (size > 0.0) normal = normalize(normal - (t * slope.x + u * slope.y) * inversesqrt(size) * 0.55 * faceDirection);
        }`);
  };
  return material;
}

const pictures = new Map<string, Promise<THREE.Texture>>();
const picture = (name: string) => {
  if (!pictures.has(name)) pictures.set(name, new THREE.TextureLoader().loadAsync(asset(`hand/${name}.webp`)).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }));
  return pictures.get(name)!;
};
const asset = (file: string) => new URL(file, new URL('.', location.href)).href;

export async function loadGlove(side: 'Left' | 'Right') {
  const [gltf, back, palm] = await Promise.all([new GLTFLoader().loadAsync(asset(`hand/${side.toLowerCase()}.glb`)), picture('back'), picture('palm')]);
  const glove = new Glove(gltf.scene);
  glove.mesh.geometry = rounded(glove.mesh.geometry);
  glove.mesh.material = fabric(back, palm, side === 'Left');
  return glove;
}

/** Lights a scene like a product shot: a dark studio with a few soft lights, which is also what the glass reflects. */
export function studio(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  const room = new THREE.Scene(), box = (colour: string, power: number, w: number, h: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(power), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m);
  };
  room.background = new THREE.Color('#0a0b10');
  box('#ffffff', 9, 7, 3, -2, 7, 3); box('#dfe8ff', 5, 1.4, 7, -7, 1, 3); box('#ffe9d8', 3.2, 1, 6, 7, 1.5, 2); box('#cfdcff', 1.1, 10, 4, 0, -7, 2); box('#ffffff', 1.5, 6, 1.2, 1, 3.4, 8);
  const maker = new THREE.PMREMGenerator(renderer); scene.environment = maker.fromScene(room, 0.025).texture; maker.dispose();
  for (const [colour, power, x, y, z] of [['#fff3e8', 2.5, -0.8, 1.2, 1.1], ['#a9c0ff', 3.4, 1.6, 0.7, -1.1], ['#ffc4b4', 1.4, -1.7, 0.1, -0.9]] as const) {
    const light = new THREE.DirectionalLight(colour, power); light.position.set(x, y, z); scene.add(light);
  }
}


export const vectors = (flat: number[], turnX = 1, turnY = -1, turnZ = -1) => Array.from({ length: 21 }, (_, i) => new THREE.Vector3(flat[i * 3] * turnX, flat[i * 3 + 1] * turnY, flat[i * 3 + 2] * turnZ));
/** Stands a right hand upright with its palm towards the viewer, then turns it as asked. */
export function upright(points: THREE.Vector3[], x = 0, y = 0, z = 0) {
  const turn = palmTurn(points[0], points[5], points[9], points[17]).invert().premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'ZYX')));
  return points.map(p => V(p).applyQuaternion(turn));
}

/** Draws a glove flat onto a page: over the camera picture, or as an illustration. One unit is one pixel. */
export class GloveView {
  readonly canvas = document.createElement('canvas');
  private renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true });
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(0, 1, 0, -1, -4000, 4000);
  private gloves = new Map<string, Glove>();
  readonly ready: Promise<unknown>;

  constructor(sides: ('Left' | 'Right')[] = ['Right', 'Left']) {
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.15;
    studio(this.renderer, this.scene);
    this.ready = Promise.all(sides.map(async side => { const g = await loadGlove(side); g.object.visible = false; this.scene.add(g.object); this.gloves.set(side, g); }));
  }
  /** `x`, `y` is the middle of the palm and `palm` the length from wrist to middle knuckle, all in pixels. False until the glove has loaded. */
  draw(w: number, h: number, points: THREE.Vector3[], side: 'Left' | 'Right', x: number, y: number, palm: number, share = 1) {
    const glove = this.gloves.get(side);
    if (!glove) return false;
    if (this.canvas.width !== w || this.canvas.height !== h) { this.renderer.setSize(w, h, false); this.camera.right = w; this.camera.bottom = -h; this.camera.updateProjectionMatrix(); }
    for (const g of this.gloves.values()) g.object.visible = g === glove;
    glove.aim(points); glove.ease(share);
    const scale = palm / glove.palm;
    glove.object.scale.setScalar(scale); glove.object.position.set(x, -y, 0).addScaledVector(glove.centre(), -scale);
    this.renderer.render(this.scene, this.camera);
    return true;
  }
}
