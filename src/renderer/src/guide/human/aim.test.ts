import assert from "node:assert/strict";
import { test } from "node:test";
import { Euler, Object3D, Quaternion, Vector3 } from "three";
import { aimArm, look, type Arm } from "./aim.ts";

/** A body turned at an odd angle with a bent, twisted arm, like a frame of a real animation. */
function rig() {
  const root = new Object3D();
  root.rotation.set(0.2, -0.7, 0.1);
  root.position.set(3, 0, -1);
  const shoulder = new Object3D();
  shoulder.position.set(-0.2, 1.45, 0);
  shoulder.rotation.set(0.3, 0.1, -0.4);
  const arm = new Object3D();
  arm.position.set(-0.1, 0, 0);
  arm.rotation.set(0.5, -0.3, 1.1);
  const fore = new Object3D();
  fore.position.set(-0.28, 0, 0);
  fore.rotation.set(0, 0.9, 0.2);
  const hand = new Object3D();
  hand.position.set(-0.25, 0, 0);
  hand.rotation.set(0.4, 0, 0.3);
  const tip = new Object3D();
  tip.position.set(-0.17, 0.01, 0.02);
  root.add(shoulder);
  shoulder.add(arm);
  arm.add(fore);
  fore.add(hand);
  hand.add(tip);
  const head = new Object3D();
  head.position.set(0, 1.65, 0);
  head.rotation.set(-0.2, 0.4, 0);
  root.add(head);
  root.updateMatrixWorld(true);
  const a: Arm = {
    arm,
    fore,
    hand,
    tip,
    foreStraight: new Quaternion().setFromEuler(new Euler(0, 0.12, 0)),
    handStraight: new Quaternion(),
    palm: new Vector3(0, -1, 0),
  };
  return { root, a, head };
}

const angle = (u: Vector3, v: Vector3) => u.clone().normalize().angleTo(v.clone().normalize());

test("the shoulder→fingertip line goes through the target exactly", () => {
  for (const target of [new Vector3(0, 2, 1), new Vector3(1, 0.3, 2), new Vector3(5, 3, -2), new Vector3(2.5, 1.2, 0.5)]) {
    const { a } = rig();
    aimArm(a, target, 1);
    const s = a.arm.getWorldPosition(new Vector3());
    const f = a.tip.getWorldPosition(new Vector3());
    assert.ok(angle(f.sub(s), target.clone().sub(s)) < 1e-4, `off by ${angle(f.sub(s), target.clone().sub(s))}`);
  }
});

test("pointing sideways rolls the arm so the palm faces down", () => {
  const { a } = rig();
  aimArm(a, new Vector3(0, 1.5, 3), 1);
  const palm = a.palm.clone().applyQuaternion(a.hand.getWorldQuaternion(new Quaternion()));
  assert.ok(palm.y < -0.6, `palm ${palm.toArray()}`);
});

test("a half-blended aim moves part of the way", () => {
  const { a } = rig();
  const target = new Vector3(0, 2.5, 2);
  const s = a.arm.getWorldPosition(new Vector3());
  const before = angle(a.tip.getWorldPosition(new Vector3()).sub(s), target.clone().sub(s));
  aimArm(a, target, 0.5);
  const after = angle(a.tip.getWorldPosition(new Vector3()).sub(s), target.clone().sub(s));
  assert.ok(after < before && after > 1e-3);
});

test("the head turns to the target, but no further than its limit", () => {
  const { head } = rig();
  const forward = new Vector3(0, 0, 1);
  const near = head.getWorldPosition(new Vector3()).add(
    forward.clone().applyQuaternion(head.getWorldQuaternion(new Quaternion())).applyAxisAngle(new Vector3(0, 1, 0), 0.5),
  );
  look([{ bone: head, forward, share: 1, max: 1.2 }], near, 1);
  const f = forward.clone().applyQuaternion(head.getWorldQuaternion(new Quaternion()));
  assert.ok(angle(f, near.clone().sub(head.getWorldPosition(new Vector3()))) < 1e-4);

  const r2 = rig();
  const before = forward.clone().applyQuaternion(r2.head.getWorldQuaternion(new Quaternion()));
  const behind = r2.head.getWorldPosition(new Vector3()).sub(before);
  look([{ bone: r2.head, forward, share: 1, max: 0.8 }], behind, 1);
  const after = forward.clone().applyQuaternion(r2.head.getWorldQuaternion(new Quaternion()));
  assert.ok(Math.abs(angle(before, after) - 0.8) < 1e-3, `turned ${angle(before, after)}`);
});
