// The 3D guide: a rigged person (Mixamo files, see resources/guide/README.md) drawn with three.js in a small
// transparent canvas. Animation clips give it life (breathing, walking, hopping, cheering, thinking); on top of each
// frame the arm, head and eyes are aimed at the exact target (./aim.ts). Frames are drawn only while something moves,
// at a lower rate while it just stands there, and not at all while it's hidden. Nothing here calls the AI.
import {
  AnimationAction,
  AnimationClip,
  AnimationMixer,
  Bone,
  Box3,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  Scene,
  SRGBColorSpace,
  Vector3,
  VectorKeyframeTrack,
  WebGLRenderer,
  type Material,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { CharacterProps, Pose } from "../character.ts";
import { FEET, FIG_H, H, W } from "./figure.ts";
import { aimArm, curlFor, look, pointFingers, type Arm, type Finger, type Looker } from "./aim.ts";

// ---------- size and shape (./figure.ts) ----------

/** Points a little in front of the body (toward the viewer), like pointing at a screen in front of you. */
const TARGET_Z = FIG_H * 0.18;
/** Frames per second while it only stands and breathes (moving, turning and cheering run at the display's rate). */
const CALM_FPS = 30;

// ---------- loading ----------

export type ClipName = "idle" | "shift" | "walk" | "jump" | "wave" | "celebrate" | "think";
const CLIP_NAMES: ClipName[] = ["idle", "shift", "walk", "jump", "wave", "celebrate", "think"];

export type Loaded = { model: Object3D; clips: Partial<Record<ClipName, AnimationClip>> };

let loading: Promise<Loaded | null> | null = null;

/** Loads the person and its clips once (the overlay asks ahead of time, while hidden). null = files missing. */
export function loadHuman(): Promise<Loaded | null> {
  loading ??= load().catch((err) => {
    console.error("Guide character failed to load:", err);
    return null;
  });
  return loading;
}

const yieldToEvents = () => new Promise((r) => setTimeout(r, 0));

async function parse(name: string, data: Uint8Array): Promise<{ scene: Object3D; animations: AnimationClip[] }> {
  const buf = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  if (name.endsWith(".glb")) {
    const g = await new GLTFLoader().parseAsync(buf, "");
    return { scene: g.scene, animations: g.animations };
  }
  const g = new FBXLoader().parse(buf, "");
  return { scene: g, animations: g.animations };
}

async function load(): Promise<Loaded | null> {
  const files = await window.api.guideAssets();
  const main = files.find((f) => /^character\.(fbx|glb)$/.test(f.name));
  if (!main) {
    console.warn("Guide character: no resources/guide/character.fbx yet (see resources/guide/README.md)");
    return null;
  }
  const { scene: model, animations } = await parse(main.name, main.data);
  const clips: Loaded["clips"] = {};
  // Clips inside the character file, by name ("idle", "walk", ...); a lone unnamed one is its idle.
  for (const c of animations) {
    const n = c.name.toLowerCase() as ClipName;
    if (CLIP_NAMES.includes(n)) clips[n] = c;
  }
  // One file per clip: idle.fbx, walk.fbx, ... (the first animation in each). Parsed one per task, so the overlay
  // keeps answering while they load.
  for (const f of files) {
    const n = f.name.replace(/\.(fbx|glb)$/, "") as ClipName;
    if (!CLIP_NAMES.includes(n)) continue;
    await yieldToEvents();
    const clip = (await parse(f.name, f.data)).animations[0];
    if (clip) clips[n] = clip;
  }
  if (!clips.idle && animations.length === 1) clips.idle = animations[0];
  if (!clips.idle) console.warn("Guide character: no idle animation (resources/guide/idle.fbx)");
  for (const [n, c] of Object.entries(clips)) clips[n as ClipName] = inPlace(c!, n as ClipName);
  return { model, clips };
}

/** The bone's name without the rig's prefix: "mixamorig:LeftArm" / "mixamorigLeftArm" -> "LeftArm". */
const key = (name: string) => name.replace(/^.*:/, "").replace(/^mixamorig\d*/, "");

/**
 * Keeps a clip on the spot: the overlay moves the character across the screen, so the hips' forward/sideways drift
 * is removed. Up/down stays (breathing, the hop's rise).
 */
function inPlace(clip: AnimationClip, name: ClipName): AnimationClip {
  const c = clip.clone();
  c.name = name;
  c.tracks = c.tracks.filter((t) => {
    const [node, prop] = t.name.split(".");
    // Only the hips move the body; other bones' position tracks just fight a rig with different proportions.
    return prop !== "position" || key(node) === "Hips";
  });
  for (const t of c.tracks) {
    if (!(t instanceof VectorKeyframeTrack) || !t.name.endsWith(".position")) continue;
    const v = t.values;
    const x0 = v[0];
    const z0 = v[2];
    for (let i = 0; i < v.length; i += 3) {
      v[i] = x0;
      v[i + 2] = z0;
    }
  }
  return c;
}

/** When the hop is in the air: the stretch where the hips are well above where they start. */
function airborne(clip: AnimationClip, height: number): { from: number; to: number } | null {
  const t = clip.tracks.find((k) => k.name.endsWith(".position") && key(k.name.split(".")[0]) === "Hips");
  if (!t) return null;
  const y0 = t.values[1];
  let from = -1;
  let to = -1;
  for (let i = 0; i < t.times.length; i++) {
    if (t.values[i * 3 + 1] - y0 > height * 0.04) {
      if (from < 0) from = t.times[i];
      to = t.times[i];
    }
  }
  return from < 0 ? null : { from, to };
}

// ---------- the engine ----------

/** Eases `v` toward `to` at `rate` per second (frame-rate independent). */
const damp = (v: number, to: number, rate: number, dt: number) => to + (v - to) * Math.exp(-rate * dt);

type Side = { arm: Arm; fingers: Finger[] };

/** Shapes and sizes used to draw a soft shadow under the feet. */
function shadowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(0,0,0,0.55)");
  r.addColorStop(0.6, "rgba(0,0,0,0.18)");
  r.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

/** FBX files come with old-style (Phong) materials: these are swapped for physically based ones, lit by the room. */
function upgrade(m: Material): Material {
  const old = m as Material & {
    map?: MeshStandardMaterial["map"];
    normalMap?: MeshStandardMaterial["normalMap"];
    alphaMap?: MeshStandardMaterial["alphaMap"];
    color?: Color;
    shininess?: number;
  };
  if (m instanceof MeshStandardMaterial) return m;
  const cut = !!old.alphaMap || (m.transparent && !!old.map);
  const n = new MeshStandardMaterial({
    name: m.name,
    map: old.map ?? null,
    normalMap: old.normalMap ?? null,
    alphaMap: old.alphaMap ?? null,
    color: old.color ? old.color.clone() : new Color(0xffffff),
    roughness: old.shininess !== undefined ? Math.min(0.95, Math.max(0.35, 1 - old.shininess / 120)) : 0.7,
    metalness: 0,
    side: m.side,
    // Hair and lashes are cut out by their texture rather than blended, so nothing sorts wrongly.
    alphaTest: cut ? 0.4 : 0,
    transparent: false,
  });
  if (n.map) n.map.colorSpace = SRGBColorSpace;
  m.dispose();
  return n;
}

export class Human {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera: PerspectiveCamera;
  private mixer: AnimationMixer;
  /** Whole figure (moved up for a hop without a hop clip) > turn (yaw) > the rig. */
  private body = new Group();
  private turnGroup = new Group();
  private shadow: Mesh;
  private actions: Partial<Record<ClipName, AnimationAction>> = {};
  private current: AnimationAction | null = null;
  private sides: { right: Side; left: Side } | null = null;
  private lookers: Looker[] = [];
  private hips: Object3D | null = null;
  private hipsRest = 0;
  private scale = 1;
  private air: { from: number; to: number } | null = null;

  private props: CharacterProps | null = null;
  private yaw = 0;
  private aimW = 0;
  private lookW = 0;
  private target = new Vector3();
  private hasTarget = false;
  /** Busy (draw every frame) until this time: a crossfade or a one-off clip is playing. */
  private busyUntil = 0;
  /** A procedural hop (when there's no hop clip): start time and length. */
  private hop: { t0: number; ms: number; h: number } | null = null;
  private nextShift = 0;
  private shiftEnds = 0;

  private raf = 0;
  private timer = 0;
  private last = 0;
  private disposed = false;

  constructor(
    private canvas: HTMLCanvasElement,
    loaded: Loaded,
  ) {
    const r = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.setSize(W, H, false);
    r.setClearColor(0x000000, 0);
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = NeutralToneMapping;
    r.toneMappingExposure = 1.05;
    this.renderer = r;

    // A camera whose z = 0 plane is exactly the box in CSS px (x right, y up, origin in the middle), with a little
    // perspective so the person looks real.
    const fov = 22;
    const dist = H / 2 / Math.tan((fov * Math.PI) / 360);
    this.camera = new PerspectiveCamera(fov, W / H, 10, dist * 4);
    this.camera.position.set(0, 0, dist);

    // Light: a soft room for reflections and fill, a warm key from the upper left, a cool rim from behind.
    const pmrem = new PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();
    const key = new DirectionalLight(0xfff1e0, 2.2);
    key.position.set(-1.2, 2, 2.4);
    const rim = new DirectionalLight(0xdde8ff, 1.6);
    rim.position.set(1.4, 1.6, -2);
    this.scene.add(key, rim, new HemisphereLight(0xffffff, 0x5a5048, 0.35));

    // The person: scaled to FIG_H px, feet on the floor line, facing the viewer.
    const model = loaded.model;
    model.position.set(0, 0, 0);
    model.rotation.set(0, 0, 0);
    model.scale.setScalar(1);
    model.traverse((o) => {
      if ((o as Mesh).isMesh) {
        const m = o as Mesh;
        m.frustumCulled = false; // a skinned mesh's bounds don't follow its pose
        m.material = Array.isArray(m.material) ? m.material.map(upgrade) : upgrade(m.material);
      }
    });
    // The bones as loaded are the rest pose (a T-pose for Mixamo files): measure and set up from it. (Not
    // skeleton.pose(): it ignores a scaled parent such as a glTF armature, and the person ends up 1/100 the size.)
    model.updateMatrixWorld(true);
    // Measured from the bones (top of the head to the toes): skinned meshes' bounds are unreliable across files.
    const box = new Box3();
    const at = new Vector3();
    model.traverse((o) => {
      if ((o as Bone).isBone) box.expandByPoint(o.getWorldPosition(at));
    });
    if (box.isEmpty()) box.setFromObject(model);
    const tall = (box.max.y - box.min.y) * 1.02 || 1; // the head's top bone sits just under the hair
    this.scale = FIG_H / tall;
    model.scale.setScalar(this.scale);
    model.position.set(-((box.min.x + box.max.x) / 2) * this.scale, -box.min.y * this.scale, -((box.min.z + box.max.z) / 2) * this.scale);
    this.turnGroup.add(model);
    this.body.add(this.turnGroup);
    this.body.position.set(0, H / 2 - FEET, 0);
    this.scene.add(this.body);

    const shadow = new Mesh(
      new PlaneGeometry(1, 1),
      new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.32 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(FIG_H * 0.42, FIG_H * 0.14, 1);
    shadow.position.set(0, H / 2 - FEET + 0.5, 0);
    shadow.renderOrder = -1;
    this.shadow = shadow;
    this.scene.add(shadow);

    this.scene.updateMatrixWorld(true);
    this.rig(model);

    this.mixer = new AnimationMixer(model);
    for (const [n, clip] of Object.entries(loaded.clips)) {
      const a = this.mixer.clipAction(clip!);
      const once = n === "jump" || n === "wave" || n === "celebrate" || n === "shift";
      a.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity);
      a.clampWhenFinished = once;
      this.actions[n as ClipName] = a;
    }
    if (loaded.clips.jump) this.air = airborne(loaded.clips.jump, tall);
    this.play("idle", 0);
    this.nextShift = performance.now() + 9000;
  }

  /** Finds the bones it aims and records their bind-pose shapes (straight arm, palm, finger curls, face forward). */
  private rig(model: Object3D) {
    const bones = new Map<string, Object3D>();
    model.traverse((o) => {
      if ((o as Bone).isBone || o.type === "Bone" || /mixamorig/i.test(o.name)) bones.set(key(o.name), o);
    });
    const b = (n: string) => bones.get(n);
    this.hips = b("Hips") ?? null;
    if (this.hips) this.hipsRest = this.hips.position.y;

    const q = new Quaternion();
    const worldQ = (o: Object3D) => o.getWorldQuaternion(new Quaternion());
    const down = new Vector3(0, -1, 0); // palms face down in the T-pose
    const side = (s: "Right" | "Left"): Side | null => {
      const arm = b(`${s}Arm`);
      const fore = b(`${s}ForeArm`);
      const hand = b(`${s}Hand`);
      if (!arm || !fore || !hand) return null;
      const tip = b(`${s}HandIndex4`) ?? b(`${s}HandIndex3`) ?? b(`${s}HandIndex1`) ?? hand;
      const fingers: Finger[] = [];
      const curl = (name: string, angles: number[]) => {
        for (let i = 1; i <= angles.length; i++) {
          const bone = b(`${s}Hand${name}${i}`);
          const child = b(`${s}Hand${name}${i + 1}`);
          if (!bone || !child) continue;
          fingers.push({ bone, straight: bone.quaternion.clone(), curl: curlFor(bone, child, down, angles[i - 1]) });
        }
      };
      curl("Index", [0.05, 0.05, 0.03]);
      curl("Middle", [1.35, 1.5, 0.9]);
      curl("Ring", [1.4, 1.55, 0.9]);
      curl("Pinky", [1.45, 1.5, 0.9]);
      curl("Thumb", [0.15, 0.45, 0.35]);
      // A slightly soft elbow reads as relaxed; the fingertip still lands on the exact line (aimArm aims the tip).
      const foreStraight = fore.quaternion.clone();
      return {
        arm: {
          arm,
          fore,
          hand,
          tip,
          foreStraight,
          handStraight: hand.quaternion.clone(),
          palm: down.clone().applyQuaternion(q.copy(worldQ(hand)).invert()),
        },
        fingers,
      };
    };
    const right = side("Right");
    const left = side("Left");
    if (right && left) this.sides = { right, left };

    const forward = (o: Object3D) => new Vector3(0, 0, 1).applyQuaternion(worldQ(o).invert());
    const neck = b("Neck");
    const head = b("Head");
    if (neck) this.lookers.push({ bone: neck, forward: forward(neck), share: 0.35, max: 0.6 });
    if (head) this.lookers.push({ bone: head, forward: forward(head), share: 1, max: 0.9 });
    for (const e of ["LeftEye", "RightEye"]) {
      const eye = b(e);
      if (eye) this.lookers.push({ bone: eye, forward: forward(eye), share: 1, max: 0.35 });
    }
  }

  /** Cross-fades to a clip (falls back to idle when the clip wasn't downloaded). */
  private play(name: ClipName, fade: number, opts: { time?: number; speed?: number } = {}) {
    const a = this.actions[name] ?? this.actions.idle;
    if (!a) return;
    const restart = name !== "idle" || a !== this.current;
    if (a === this.current && !restart) return;
    a.reset();
    a.time = opts.time ?? 0;
    a.setEffectiveTimeScale(opts.speed ?? 1);
    a.setEffectiveWeight(1);
    a.play();
    if (this.current && this.current !== a && fade > 0) this.current.crossFadeTo(a, fade, false);
    else if (this.current && this.current !== a) this.current.stop();
    this.current = a;
    this.busyUntil = Math.max(this.busyUntil, performance.now() + fade * 1000 + 50);
  }

  /** The overlay's latest wishes. Cheap: it only records them and wakes the loop. */
  set(p: CharacterProps) {
    const prev = this.props;
    this.props = p;
    if (p.target) {
      // Box px -> the point in 3D that projects onto it, a little in front of the body.
      const x = p.target.x - W / 2;
      const y = H / 2 - p.target.y;
      const s = (this.camera.position.z - TARGET_Z) / this.camera.position.z;
      this.target.set(x * s, y * s, TARGET_Z);
      this.hasTarget = true;
    } else this.hasTarget = false;

    const posed = !prev || prev.pose !== p.pose || (p.pose === "move" && prev.hop !== p.hop);
    if (posed) this.enter(p.pose);
    if (p.visible) this.wake();
    else this.sleep();
  }

  private enter(pose: Pose) {
    const p = this.props!;
    const now = performance.now();
    this.hop = null;
    switch (pose) {
      case "move": {
        if (p.move.kind === "walk") {
          // Match the steps to the slide: a walk cycle covers about 0.75 body heights.
          const clip = this.actions.walk?.getClip();
          const speed = clip ? (pxPerSec(p) * clip.duration) / (FIG_H * 0.75) : 1;
          this.play("walk", 0.15, { speed: Math.min(1.8, Math.max(0.7, speed)) });
        } else if (this.actions.jump && this.air) {
          // Play the hop's take-off to landing over the trip.
          const span = this.air.to - this.air.from + 0.3;
          this.play("jump", 0.1, { time: Math.max(0, this.air.from - 0.15), speed: span / (p.move.ms / 1000) });
        } else {
          this.play("idle", 0.1);
          this.hop = { t0: now, ms: p.move.ms, h: Math.min(70, 30 + p.move.ms * 0.04) };
        }
        this.busyUntil = now + p.move.ms + 300;
        break;
      }
      case "celebrate":
        this.play("celebrate", 0.2);
        if (!this.actions.celebrate) this.hop = { t0: now, ms: 420, h: 26 };
        this.busyUntil = now + 1600;
        break;
      case "wave":
        this.play("wave", 0.25);
        this.busyUntil = now + 1800;
        break;
      case "think":
        this.play("think", 0.35);
        break;
      default:
        this.play("idle", 0.3);
    }
  }

  // ---------- the loop ----------

  private wake() {
    if (this.disposed || this.raf || this.timer) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private sleep() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    this.raf = 0;
    this.timer = 0;
  }

  /** Standing still: idle/point/think, settled weights and turn, no fade or one-off clip running. */
  private calm(now: number) {
    const p = this.props;
    if (!p || now < this.busyUntil || this.hop) return false;
    if (p.pose === "move" || p.pose === "celebrate" || p.pose === "wave") return false;
    const [yaw, aim, lookW] = this.goals();
    return Math.abs(this.yaw - yaw) < 0.003 && Math.abs(this.aimW - aim) < 0.003 && Math.abs(this.lookW - lookW) < 0.003;
  }

  /** Where the turn, the pointing arm and the gaze are heading for the current pose. */
  private goals(): [yaw: number, aim: number, look: number] {
    const p = this.props!;
    const toward = p.turn === "left" ? -1 : 1; // facing the viewer is 0; turning to screen-left is negative
    switch (p.pose) {
      case "move":
        return [(p.move.dir === "left" ? -1 : 1) * (p.move.kind === "walk" ? 1.35 : 0.9), 0, 0];
      case "point":
        return [toward * 0.5, this.hasTarget ? 1 : 0, this.hasTarget ? 1 : 0];
      case "idle":
        return [toward * (this.hasTarget ? 0.35 : 0.15), 0, this.hasTarget ? 0.7 : 0];
      default:
        return [0, 0, 0];
    }
  }

  private frame = (now: number) => {
    this.raf = 0;
    if (this.disposed || !this.props?.visible) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.update(dt, now);
    this.renderer.render(this.scene, this.camera);
    // While it just stands there, draw at CALM_FPS; otherwise at the display's rate.
    if (this.calm(now)) {
      this.timer = window.setTimeout(() => {
        this.timer = 0;
        this.raf = requestAnimationFrame(this.frame);
      }, 1000 / CALM_FPS - 4);
    } else this.raf = requestAnimationFrame(this.frame);
  };

  private update(dt: number, now: number) {
    const p = this.props!;
    // Now and then, while standing, shift weight from one foot to the other.
    if ((p.pose === "idle" || p.pose === "point") && this.actions.shift && this.current === this.actions.idle && now > this.nextShift) {
      this.play("shift", 0.6);
      this.shiftEnds = now + this.actions.shift.getClip().duration * 1000 - 700;
      this.nextShift = now + 11000 + Math.random() * 7000;
    }
    if (this.current === this.actions.shift && now > this.shiftEnds && (p.pose === "idle" || p.pose === "point")) this.play("idle", 0.7);
    // After a one-off clip (cheer, wave) the overlay normally moves on; if not, settle back to idle.
    if (this.current && this.current !== this.actions.idle && this.current.loop === LoopOnce && !this.current.isRunning() && p.pose !== "move") {
      this.play(p.pose === "think" ? "think" : "idle", 0.4);
    }

    this.mixer.update(dt);

    const [yaw, aim, lookW] = this.goals();
    this.yaw = damp(this.yaw, yaw, p.pose === "move" ? 14 : 7, dt);
    this.aimW = damp(this.aimW, aim, aim > this.aimW ? 7 : 5, dt);
    this.lookW = damp(this.lookW, lookW, 6, dt);
    if (Math.abs(this.yaw - yaw) < 0.003) this.yaw = yaw;
    if (Math.abs(this.aimW - aim) < 0.003) this.aimW = aim;
    if (Math.abs(this.lookW - lookW) < 0.003) this.lookW = lookW;
    this.turnGroup.rotation.y = this.yaw;

    // A hop drawn in code (no hop clip): a simple arc.
    let rise = 0;
    if (this.hop) {
      const k = (now - this.hop.t0) / this.hop.ms;
      if (k >= 1) this.hop = null;
      else rise = Math.sin(Math.PI * k) * this.hop.h;
    }
    this.body.position.y = H / 2 - FEET + rise;
    this.scene.updateMatrixWorld(true);

    // The shadow shrinks and fades as the person leaves the ground.
    const hipsUp = this.hips ? Math.max(0, (this.hips.position.y - this.hipsRest) * this.scale) + rise : rise;
    const f = Math.max(0.35, 1 - hipsUp / 90);
    this.shadow.scale.set(FIG_H * 0.42 * f, FIG_H * 0.14 * f, 1);
    (this.shadow.material as MeshBasicMaterial).opacity = 0.32 * f;

    // Aim on top of the animation: fingers, then arm, then neck, head and eyes.
    if (this.sides && this.aimW > 0 && this.hasTarget) {
      const s = p.turn === "left" ? this.sides.right : this.sides.left;
      pointFingers(s.fingers, this.aimW);
      aimArm(s.arm, this.target, this.aimW);
    }
    if (this.lookW > 0 && this.hasTarget) look(this.lookers, this.target, this.lookW);
  }

  dispose() {
    this.disposed = true;
    this.sleep();
    this.mixer.stopAllAction();
    this.body.removeFromParent();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/** The slide's speed in px/s for a trip. */
function pxPerSec(p: CharacterProps) {
  return (p.move.dist || FIG_H) / Math.max(0.1, p.move.ms / 1000);
}
