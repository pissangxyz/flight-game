// The aircraft: a bush plane built from primitives ("Elang Laut", an original
// design) and the arcade flight model that flies it. World units are metres;
// speeds are m/s internally and shown to the pilot in knots and feet.

import * as THREE from 'three';
import { clamp, lerp, dampFactor, DEG } from './util.js';
import { terrainHeight } from './terrain.js';

export const STALL_SPEED = 30; // m/s, below this the wing stops flying
export const TAKEOFF_SPEED = 34; // m/s, wheels leave the runway
const MAX_SPEED = 92; // m/s at full throttle, level flight
const MIN_SPEED = 12;

function paintMaterial(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.45,
    metalness: 0.25,
    ...opts,
  });
}

// Builds the visible aircraft. Faces +Z (its nose). Returns { group, propeller,
// navLights } so the loop can spin the prop and blink the lights.
export function buildAircraft() {
  const cream = paintMaterial(0xf3e9d2);
  const teal = paintMaterial(0x0f766e);
  const orange = paintMaterial(0xf97316);
  const dark = paintMaterial(0x1f2937, { roughness: 0.3, metalness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x0e2a3f,
    roughness: 0.08,
    metalness: 0.65,
  });

  const group = new THREE.Group();
  group.name = 'ElangLaut';

  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.5, 6.4, 12), cream);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.castShadow = true;
  group.add(fuselage);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.85, 2.0, 12), teal);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 4.2;
  nose.castShadow = true;
  group.add(nose);

  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.2, 10), cream);
  tailCone.rotation.x = -Math.PI / 2;
  tailCone.position.z = -4.2;
  group.add(tailCone);

  // Orange cheatline stripe along the fuselage.
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.22, 6.0), orange);
  stripe.position.set(0, 0.05, 0.1);
  group.add(stripe);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.78, 16, 12), glass);
  canopy.scale.set(0.95, 0.72, 1.7);
  canopy.position.set(0, 0.72, 1.5);
  group.add(canopy);

  // High wing with a slight dihedral, teal on top.
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.16, 2.1), teal);
    wing.position.set(side * 2.7, 0.62, 0.7);
    wing.rotation.z = side * -0.09;
    wing.castShadow = true;
    group.add(wing);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 2.1), orange);
    tip.position.set(side * 5.25, 0.86, 0.7);
    tip.rotation.z = side * -0.09;
    group.add(tip);
  }

  const stabilizer = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.12, 1.1), teal);
  stabilizer.position.set(0, 0.25, -4.4);
  group.add(stabilizer);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.7, 1.7), orange);
  fin.position.set(0, 0.95, -4.4);
  group.add(fin);

  // Propeller: spinner + two blades, spins around the Z axis.
  const propeller = new THREE.Group();
  propeller.position.z = 5.35;
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.9, 10), orange);
  spinner.rotation.x = Math.PI / 2;
  propeller.add(spinner);
  for (const a of [0, Math.PI]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.6, 0.08), dark);
    blade.rotation.z = a;
    blade.position.z = 0.15;
    propeller.add(blade);
  }
  group.add(propeller);

  // Fixed landing gear: two wheels and a tail wheel.
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.0, 6), dark);
    strut.position.set(side * 0.85, -0.9, 1.2);
    group.add(strut);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 12), dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 0.85, -1.35, 1.2);
    group.add(wheel);
  }

  const navLights = {};
  const lightGeo = new THREE.SphereGeometry(0.12, 8, 8);
  navLights.left = new THREE.Mesh(
    lightGeo,
    new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff2020, emissiveIntensity: 2 }),
  );
  navLights.left.position.set(-5.45, 0.62, 0.7);
  navLights.right = new THREE.Mesh(
    lightGeo,
    new THREE.MeshStandardMaterial({ color: 0x003300, emissive: 0x20ff40, emissiveIntensity: 2 }),
  );
  navLights.right.position.set(5.45, 0.62, 0.7);
  navLights.tail = new THREE.Mesh(
    lightGeo,
    new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffffff, emissiveIntensity: 2 }),
  );
  navLights.tail.position.set(0, 0.4, -5.3);
  group.add(navLights.left, navLights.right, navLights.tail);

  group.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return { group, propeller, navLights };
}

// Arcade flight model: throttle sets target speed, bank turns the nose,
// pitch trades speed for altitude. Deliberately forgiving at low speed.
export class Aircraft {
  constructor(mesh) {
    this.mesh = mesh;
    this.position = new THREE.Vector3(250, 12, 1380);
    this.yaw = Math.PI; // facing north (-Z), down the runway
    this.pitch = 0;
    this.roll = 0;
    this.speed = 0;
    this.throttle = 0;
    this.fuel = 1;
    this.hull = 1; // airframe integrity; hard landings chip it away
    this.hardLanding = 0; // damage dealt by the last touchdown (0 = gentle)
    this.grounded = true;
    this.crashed = false;
    this.crashReason = '';
    this.propAngle = 0;
    this.verticalSpeed = 0;
    this.onRunway = true;
  }

  get speedKnots() {
    return this.speed * 1.94384;
  }

  get altitudeFeet() {
    return Math.max(0, this.position.y * 3.28084);
  }

  get headingDegrees() {
    let h = (-this.yaw * 180) / Math.PI;
    h = ((h % 360) + 360) % 360;
    return h;
  }

  get forward() {
    return new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    );
  }

  resetToRunway() {
    this.position.set(250, 12, 1380);
    this.yaw = Math.PI;
    this.pitch = 0;
    this.roll = 0;
    this.speed = 0;
    this.throttle = 0;
    this.fuel = 1;
    this.hull = 1;
    this.hardLanding = 0;
    this.grounded = true;
    this.crashed = false;
    this.crashReason = '';
    this.verticalSpeed = 0;
  }

  place(x, y, z, yaw, speed, throttle) {
    this.position.set(x, y, z);
    this.yaw = yaw;
    this.pitch = 0;
    this.roll = 0;
    this.speed = speed;
    this.throttle = throttle;
    this.hull = 1;
    this.hardLanding = 0;
    this.grounded = false;
    this.crashed = false;
    this.crashReason = '';
  }

  // input: { pitch: -1..1, roll: -1..1, throttleDelta: -1..1 } per frame.
  // Returns 'flying' | 'landed' | 'crashed'.
  step(dt, input, runway) {
    if (this.crashed) return 'crashed';
    dt = Math.min(dt, 0.05);

    if (this.fuel <= 0) this.throttle = 0;
    else this.throttle = clamp(this.throttle + input.throttleDelta * dt * 0.55, 0, 1);

    const targetSpeed = MIN_SPEED + this.throttle * (MAX_SPEED - MIN_SPEED);
    this.speed += (targetSpeed - this.speed) * dampFactor(0.4, dt);
    // Climbing bleeds speed; descending gains it back.
    this.speed -= Math.sin(this.pitch) * 9.8 * dt * 0.55;
    this.speed = clamp(this.speed, 0, 120);

    // Roll toward the commanded bank, auto-level when hands off.
    const targetRoll = input.roll * 1.05;
    this.roll += (targetRoll - this.roll) * dampFactor(input.roll !== 0 ? 3.2 : 1.1, dt);
    // Pitch toward the commanded pitch, gentle auto-level.
    const targetPitch = input.pitch * 0.5;
    this.pitch += (targetPitch - this.pitch) * dampFactor(input.pitch !== 0 ? 3.0 : 0.7, dt);
    this.pitch = clamp(this.pitch, -0.55, 0.65);

    // Coordinated turn: bank swings the heading.
    if (!this.grounded) {
      this.yaw += (9.81 * Math.tan(this.roll)) / Math.max(this.speed, 24) * dt;
    }

    const prevY = this.position.y;
    if (this.grounded) {
      // Rolling on the runway: heading locked, speed along the ground.
      const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      this.position.addScaledVector(fwd, this.speed * dt);
      this.position.y = terrainHeight(this.position.x, this.position.z) + 1.35;
      if (this.speed >= TAKEOFF_SPEED) this.grounded = false;
    } else {
      this.position.addScaledVector(this.forward, this.speed * dt);
      // Stall: below flying speed the wing quits and the nose drops.
      if (this.speed < STALL_SPEED) {
        this.pitch -= (STALL_SPEED - this.speed) * 0.012 * dt * 60 * 0.016;
        this.position.y -= (STALL_SPEED - this.speed) * 0.55 * dt;
      }
    }
    this.verticalSpeed = (this.position.y - prevY) / Math.max(dt, 1e-4);

    this.fuel = Math.max(0, this.fuel - (0.00012 + this.throttle * 0.0011) * dt);

    // Ground contact.
    const ground = terrainHeight(this.position.x, this.position.z);
    if (!this.grounded && this.position.y <= ground + 1.35) {
      const overRunway = runway && runway.contains(this.position.x, this.position.z);
      const gentle = this.verticalSpeed > -3.2 && Math.abs(this.roll) < 0.25 && this.speed < 48;
      if (overRunway && gentle) {
        this.grounded = true;
        this.position.y = ground + 1.35;
        this.pitch = 0;
        this.roll = 0;
        return 'landed';
      }
      // Hard but survivable touchdown on the strip: the airframe takes the
      // hit instead of the sortie ending. Past the survivable band it is
      // still a crash, as before.
      if (
        overRunway &&
        !gentle &&
        this.verticalSpeed > -7 &&
        Math.abs(this.roll) < 0.5 &&
        this.speed < 65
      ) {
        const dmg = 0.25 + (Math.abs(this.roll) > 0.35 ? 0.1 : 0);
        this.hull = Math.max(0, this.hull - dmg);
        this.hardLanding = dmg;
        if (this.hull <= 0) {
          this.crashed = true;
          this.crashReason = 'Airframe broke apart on a hard landing';
          return 'crashed';
        }
        this.grounded = true;
        this.position.y = ground + 1.35;
        this.pitch = 0;
        this.roll = 0;
        return 'landed';
      }
      this.crashed = true;
      this.crashReason = ground < 1 ? 'Ditched in the sea' : 'Flew into terrain';
      return 'crashed';
    }

    // Propeller spin and nav-light blink.
    this.propAngle += (2 + this.throttle * 55) * dt;
    this.mesh.propeller.rotation.z = this.propAngle;
    const blink = Math.sin(performance.now() * 0.004) > 0;
    this.mesh.navLights.tail.material.emissiveIntensity = blink ? 3 : 0.2;

    // Pose the mesh.
    this.mesh.group.position.copy(this.position);
    this.mesh.group.rotation.set(0, this.yaw, 0);
    this.mesh.group.rotateX(-this.pitch);
    this.mesh.group.rotateZ(this.roll);
    return this.grounded ? 'landed' : 'flying';
  }
}
