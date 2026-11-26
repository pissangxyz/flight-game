// The course: the runway at Bandara Senja and the eight golden rings of the
// island-hopper route. Rings are scored by flying through them; landing back
// on the runway after the last ring completes the sortie.

import * as THREE from 'three';
import { RUNWAY, terrainHeight } from './terrain.js';
import { clamp } from './util.js';

export const RING_COUNT = 8;

// Ring centres, in the order the pilot flies them. The route leaves the
// runway north, circles the volcano, sweeps the west islets, then comes home
// over the sea and the east island.
const RING_SPOTS = [
  { x: 250, y: 150, z: 700 },
  { x: -100, y: 270, z: 100 },
  { x: -650, y: 455, z: -500 },
  { x: -1150, y: 175, z: -100 },
  { x: -1450, y: 145, z: 700 },
  { x: -600, y: 165, z: 1300 },
  { x: 600, y: 175, z: 1500 },
  { x: 1400, y: 205, z: 900 },
];

const RING_RADIUS = 26;

function makeRunwayTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#2b2f36';
  ctx.fillRect(0, 0, 128, 1024);
  ctx.fillStyle = '#e8e8e8';
  // Edge lines.
  ctx.fillRect(6, 0, 4, 1024);
  ctx.fillRect(118, 0, 4, 1024);
  // Centreline dashes.
  for (let y = 20; y < 1024; y += 64) ctx.fillRect(60, y, 8, 36);
  // Threshold bars at both ends.
  for (const y0 of [8, 968]) {
    for (let i = 0; i < 4; i++) ctx.fillRect(18 + i * 26, y0, 18, 40);
  }
  // Runway number "27" near the south end.
  ctx.fillStyle = '#e8e8e8';
  ctx.font = 'bold 64px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('27', 64, 880);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,190,80,0.9)');
  g.addColorStop(0.35, 'rgba(255,170,60,0.35)');
  g.addColorStop(1, 'rgba(255,160,40,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildRunway(scene) {
  const group = new THREE.Group();
  group.name = 'RunwaySenja';
  const y = RUNWAY.elevation + 0.15;
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(RUNWAY.width, RUNWAY.length),
    new THREE.MeshStandardMaterial({ map: makeRunwayTexture(), roughness: 0.9 }),
  );
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(RUNWAY.x, y, RUNWAY.z);
  strip.receiveShadow = true;
  group.add(strip);

  // Edge lights: small warm lamps along both sides. At dusk they burn
  // brighter and each grows a glow halo, so the strip reads lit from afar.
  const lampGeo = new THREE.SphereGeometry(0.55, 8, 8);
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0x332200,
    emissive: 0xffb020,
    emissiveIntensity: 2.2,
  });
  const glowTex = makeGlowTexture();
  const halos = [];
  for (let i = 0; i <= 10; i++) {
    const z = RUNWAY.z - RUNWAY.length / 2 + (i * RUNWAY.length) / 10;
    for (const side of [-1, 1]) {
      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.set(RUNWAY.x + side * (RUNWAY.width / 2 + 2), y + 0.6, z);
      group.add(lamp);
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      halo.scale.set(7, 7, 1);
      halo.position.copy(lamp.position);
      group.add(halo);
      halos.push(halo);
    }
  }
  group.userData.lights = { lampMat, halos };

  // Windsock on a pole beside the runway.
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 12, 8),
    new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.6 }),
  );
  pole.position.set(RUNWAY.x + 24, y + 6, RUNWAY.z + 150);
  group.add(pole);
  const sock = new THREE.Mesh(
    new THREE.ConeGeometry(1.1, 5, 10, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xff7a1a, side: THREE.DoubleSide, roughness: 0.7 }),
  );
  sock.rotation.z = Math.PI / 2.4;
  sock.position.set(RUNWAY.x + 22, y + 11.4, RUNWAY.z + 150);
  group.add(sock);

  scene.add(group);
  return group;
}

function buildRing(scene, spot, index, faceAngle) {
  const group = new THREE.Group();
  group.position.set(spot.x, spot.y, spot.z);
  const torus = new THREE.Mesh(
    new THREE.TorusGeometry(RING_RADIUS, 2.4, 12, 40),
    new THREE.MeshStandardMaterial({
      color: 0x8a5a00,
      emissive: 0xffb020,
      emissiveIntensity: 1.6,
      roughness: 0.3,
      metalness: 0.6,
    }),
  );
  // The ring's hole faces the pilot's approach direction.
  torus.rotation.y = faceAngle;
  torus.castShadow = true;
  group.add(torus);
  // A faint light pillar so the next ring is visible from far away.
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 1.4, 420, 8, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffc860,
      transparent: true,
      opacity: 0.13,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  beam.position.y = 140;
  group.add(beam);
  // Number plate under the ring.
  const plate = makeNumberPlate(index + 1);
  plate.position.y = -RING_RADIUS - 12;
  group.add(plate);
  scene.add(group);
  return { group, torus, beam, spot, passed: false, bobPhase: index * 1.3 };
}

function makeNumberPlate(n) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10,20,30,0.72)';
  ctx.fill();
  ctx.strokeStyle = '#ffcf5e';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 64px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(n), 64, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const spr = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  spr.scale.set(24, 24, 1);
  return spr;
}

export class Course {
  constructor(scene) {
    this.runwayGroup = buildRunway(scene);
    this.rings = RING_SPOTS.map((spot, i) => {
      // Face each ring toward where the pilot comes from.
      const prev = i === 0 ? { x: RUNWAY.x, y: 12, z: RUNWAY.z + 230 } : RING_SPOTS[i - 1];
      const faceAngle = Math.atan2(spot.x - prev.x, spot.z - prev.z);
      return buildRing(scene, spot, i, faceAngle);
    });
    this.nextRing = 0;
    this.score = 0;
    this.ringsPassed = 0;
    this.landedAfterRings = false;
    this.freeFly = false;
  }

  // Dusk switches the runway lights on: lamps burn brighter, halos appear.
  setTimeOfDay(mode) {
    const { lampMat, halos } = this.runwayGroup.userData.lights;
    const dusk = mode === 'dusk';
    lampMat.emissiveIntensity = dusk ? 4.5 : 2.2;
    for (const halo of halos) halo.material.opacity = dusk ? 0.9 : 0;
  }

  // Free Fly: rings hidden, no scoring, just fly the islands. Landing still
  // refuels, so it is a relaxed way to learn the plane.
  setFreeFly(on) {
    this.freeFly = on;
    for (const ring of this.rings) ring.group.visible = !on;
    if (on) {
      this.nextRing = 0;
      this.ringsPassed = 0;
      this.score = 0;
    }
  }

  reset() {
    this.nextRing = 0;
    this.score = 0;
    this.ringsPassed = 0;
    this.landedAfterRings = false;
    this.freeFly = false;
    for (const ring of this.rings) {
      ring.passed = false;
      ring.group.visible = true;
      ring.torus.material.emissive.setHex(0xffb020);
      ring.torus.material.emissiveIntensity = 1.6;
      ring.beam.visible = true;
    }
  }

  // The next ring the pilot should aim for, or null when the course is done.
  get targetRing() {
    return this.nextRing < this.rings.length ? this.rings[this.nextRing] : null;
  }

  containsRunway(x, z) {
    return (
      Math.abs(x - RUNWAY.x) < RUNWAY.width / 2 + 6 &&
      Math.abs(z - RUNWAY.z) < RUNWAY.length / 2 + 6
    );
  }

  // Called every frame. Returns 'ring' when a ring is passed (with its index),
  // 'landed' when the aircraft touches down on the runway, else null.
  update(dt, t, plane) {
    for (const ring of this.rings) {
      ring.group.position.y = ring.spot.y + Math.sin(t * 0.7 + ring.bobPhase) * 2.5;
      if (!ring.passed) {
        ring.torus.material.emissiveIntensity = 1.35 + Math.sin(t * 2.2 + ring.bobPhase) * 0.45;
      }
    }
    // Free Fly has no rings to score and no finish line.
    if (this.freeFly) return null;
    const target = this.targetRing;
    if (target && !plane.crashed) {
      const dx = plane.position.x - target.group.position.x;
      const dy = plane.position.y - target.group.position.y;
      const dz = plane.position.z - target.group.position.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist < RING_RADIUS - 2 && Math.abs(dy) < 30) {
        target.passed = true;
        target.torus.material.emissive.setHex(0x20ff70);
        target.torus.material.emissiveIntensity = 1.1;
        target.beam.visible = false;
        this.nextRing++;
        this.ringsPassed++;
        this.score += 100;
        return { type: 'ring', index: this.ringsPassed };
      }
    }
    if (plane.grounded && plane.speed < 48) {
      const overRunway = this.containsRunway(plane.position.x, plane.position.z);
      if (overRunway && this.nextRing >= this.rings.length && !this.landedAfterRings) {
        this.landedAfterRings = true;
        this.score += 250;
        return { type: 'landed' };
      }
    }
    return null;
  }

  // Distance and bearing to the next ring, for the HUD compass.
  targetInfo(plane) {
    const target = this.targetRing;
    if (!target) return null;
    const dx = target.group.position.x - plane.position.x;
    const dz = target.group.position.z - plane.position.z;
    const dist = Math.hypot(dx, dz);
    const bearing = (Math.atan2(dx, dz) * 180) / Math.PI;
    return { dist, bearing, index: this.nextRing + 1 };
  }

  groundHeightAt(x, z) {
    return terrainHeight(x, z);
  }

  get runway() {
    return {
      contains: (x, z) => this.containsRunway(x, z),
    };
  }
}
