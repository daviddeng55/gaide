// Bone aiming for the 3D guide: after the animation sets a pose each frame, these turn the arm, head and eyes so they
// aim at an exact point. Plain three.js math on bones (no scene, no DOM), so it's tested directly (aim.test.ts).
//
// Pointing is exact: the upper arm turns about the shoulder until the shoulder→fingertip line passes through the
// target. On screen that line ends at the target, whatever the camera, because a projection keeps straight lines straight.
import { Object3D, Quaternion, Vector3 } from "three";

const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _d = new Vector3();
const _q = new Quaternion();
const _p = new Quaternion();
const _t = new Quaternion();
const ID = new Quaternion();
const DOWN = new Vector3(0, -1, 0);

/** Turns `bone` by the world-space rotation `q` (about its own origin), blended in by `w` (0..1). */
export function rotateWorld(bone: Object3D, q: Quaternion, w: number) {
  if (w <= 0) return;
  if (bone.parent) bone.parent.getWorldQuaternion(_p);
  else _p.identity();
  // local' = parentWorld⁻¹ · q · parentWorld · local
  _t.copy(_p).invert().multiply(q).multiply(_p).multiply(bone.quaternion);
  if (w >= 1) bone.quaternion.copy(_t);
  else bone.quaternion.slerp(_t, w);
  bone.updateMatrixWorld(true);
}

/** Limits a rotation to `max` radians (same axis, shorter turn). */
function clampAngle(q: Quaternion, max: number) {
  const angle = 2 * Math.acos(Math.min(1, Math.abs(q.w)));
  if (angle > max) q.slerp(ID, 1 - max / angle);
  return q;
}

export type Arm = {
  /** Upper arm (rotates at the shoulder), forearm, hand, and the tip of the index finger. */
  arm: Object3D;
  fore: Object3D;
  hand: Object3D;
  tip: Object3D;
  /** The forearm's and hand's local rotations for a nearly straight arm (from the bind pose). */
  foreStraight: Quaternion;
  handStraight: Quaternion;
  /** Which way the palm faces, in the hand's own space. */
  palm: Vector3;
};

/**
 * Points `arm` at `target` (world space), blended in by `w`. With w = 1 the shoulder→fingertip line goes exactly
 * through the target; the arm is then rolled about that line so the palm faces down (a natural point).
 */
export function aimArm(a: Arm, target: Vector3, w: number) {
  if (w <= 0) return;
  a.fore.quaternion.slerp(a.foreStraight, w);
  a.hand.quaternion.slerp(a.handStraight, w);
  a.arm.updateMatrixWorld(true);
  const s = a.arm.getWorldPosition(_a);
  const f = a.tip.getWorldPosition(_b).sub(s).normalize();
  const t = _c.copy(target).sub(s);
  if (t.lengthSq() < 1e-8) return;
  t.normalize();
  rotateWorld(a.arm, _q.setFromUnitVectors(f, t), w);

  // Roll about the pointing line so the palm faces down (or toward the body when pointing straight down/up).
  a.hand.getWorldQuaternion(_t);
  const palm = _d.copy(a.palm).applyQuaternion(_t);
  const want = _b.copy(DOWN).addScaledVector(t, -DOWN.dot(t)); // "down", flattened onto the plane across the line
  palm.addScaledVector(t, -palm.dot(t));
  if (want.lengthSq() < 0.04 || palm.lengthSq() < 1e-6) return;
  want.normalize();
  palm.normalize();
  const angle = Math.atan2(_a.crossVectors(palm, want).dot(t), palm.dot(want));
  rotateWorld(a.arm, _q.setFromAxisAngle(t, angle), w);
}

export type Looker = {
  bone: Object3D;
  /** The bone's forward direction (where the face looks), in its own space. */
  forward: Vector3;
  /** How much of the turn this bone takes (the neck takes some, the head the rest). */
  share: number;
  /** The most it turns (radians). */
  max: number;
};

/** Turns each bone in order (neck, then head, then eyes) to look at `target` (world space), blended in by `w`. */
export function look(chain: Looker[], target: Vector3, w: number) {
  if (w <= 0) return;
  for (const l of chain) {
    l.bone.getWorldQuaternion(_t);
    const f = _a.copy(l.forward).applyQuaternion(_t);
    const d = l.bone.getWorldPosition(_b);
    d.subVectors(target, d);
    if (d.lengthSq() < 1e-8) continue;
    d.normalize();
    _q.setFromUnitVectors(f, d);
    clampAngle(_q, l.max);
    if (l.share < 1) _q.slerp(ID, 1 - l.share);
    rotateWorld(l.bone, _q, w);
  }
}

export type Finger = { bone: Object3D; straight: Quaternion; curl: Quaternion };

/** Fingers into a pointing hand: index straight, the others curled (each bone's `curl` is its fist pose). */
export function pointFingers(fingers: Finger[], w: number) {
  if (w <= 0) return;
  for (const f of fingers) f.bone.quaternion.slerp(f.curl, w);
}

/** The bend that curls a finger bone toward the palm by `angle`, as a local rotation (from the bind pose). */
export function curlFor(bone: Object3D, child: Object3D, palmWorld: Vector3, angle: number): Quaternion {
  const dir = child.getWorldPosition(_a).sub(bone.getWorldPosition(_b)).normalize();
  // Rotating `dir` about dir × palm moves it toward the palm.
  const axisWorld = _c.crossVectors(dir, palmWorld).normalize();
  bone.getWorldQuaternion(_t);
  const axisLocal = axisWorld.applyQuaternion(_t.invert());
  return bone.quaternion.clone().multiply(_q.setFromAxisAngle(axisLocal, angle));
}
