// Island terrain, sea, sky dome and clouds for Langit Nusantara.
// The archipelago "Kepulauan Senja" is fully procedural and seeded, so every
// load renders the same islands. World units are metres; sea level is y = 0.

import * as THREE from 'three';
import { fbm2D, clamp, lerp } from './util.js';

const WORLD_SIZE = 4400;
const SEA_LEVEL = 0;

// Islands: gaussian bumps (x, z, radius, peak height).
const ISLANDS = [
  { x: -350, z: -350, r: 1500, h: 300 }, // main island, holds the volcano
  { x: 1500, z: 800, r: 750, h: 170 }, // east island
  { x: -1400, z: 1000, r: 620, h: 120 }, // west islet
  { x: 900, z: -1300, r: 520, h: 95 }, // north islet
  { x: -300, z: 1750, r: 420, h: 70 }, // south sandbar islet
  { x: 1950, z: 200, r: 380, h: 105 }, // far-east rocky islet, off the course
  { x: -1950, z: -1150, r: 420, h: 130 }, // far north-west peak islet, off the course
];

const VOLCANO = { x: -650, z: -650, r: 520, cone: 210, craterR: 115, craterDepth: 75 };

// Runway strip, flattened into the main island's south coast.
export const RUNWAY = {
  x: 250,
  z: 1150,
  length: 430,
  width: 30,
  elevation: 10,
  heading: 0, // runway runs north-south (along -Z for takeoff)
};

function islandHeight(x, z) {
  let h = -42; // sea floor
  for (const isl of ISLANDS) {
    const d = Math.hypot(x - isl.x, z - isl.z) / isl.r;
    if (d < 1) {
      const fall = Math.pow(Math.cos((d * Math.PI) / 2), 1.35);
      h = Math.max(h, -42 + (isl.h + 42) * fall);
    }
  }
  const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  if (dv < VOLCANO.r) {
    const cone = VOLCANO.cone * Math.max(0, 1 - dv / VOLCANO.r);
    let crater = 0;
    if (dv < VOLCANO.craterR) crater = -VOLCANO.craterDepth * (1 - dv / VOLCANO.craterR);
    h = Math.max(h, h + cone + crater);
  }
  return h;
}

// The single source of truth for ground height. The mesh, the flight model
// and the landing check all call this same function.
export function terrainHeight(x, z) {
  let h = islandHeight(x, z);
  // Detail noise only where there is land, so the sea floor stays smooth.
  const landMask = clamp((h + 4) / 18, 0, 1);
  if (landMask > 0) {
    h += (fbm2D(x * 0.0016 + 7.3, z * 0.0016 + 2.9, 3) - 0.5) * 52 * landMask;
  }
  // Flatten the runway strip into the terrain.
  const du = Math.abs(z - RUNWAY.z);
  const dv = Math.abs(x - RUNWAY.x);
  if (du < RUNWAY.length / 2 + 90 && dv < RUNWAY.width / 2 + 90) {
    const fu = 1 - clamp((du - RUNWAY.length / 2) / 90, 0, 1);
    const fv = 1 - clamp((dv - RUNWAY.width / 2) / 90, 0, 1);
    const f = Math.min(fu, fv);
    const s = f * f * (3 - 2 * f);
    h = lerp(h, RUNWAY.elevation, s);
  }
  return h;
}

function colorForHeight(h, slope, out) {
  // slope: 0 = flat, 1 = cliff. Returns a THREE.Color in `out`.
  if (h < 2.5) return out.setHex(0xd9c28a); // sand beach
  if (h < 9) return out.setHex(0xc9b078); // dry grass fringe
  if (slope > 0.55) return out.setHex(0x7a6a58); // bare rock on steep faces
  if (h > 380) return out.setHex(0xf2f5f7); // snow on the volcano peak
  if (h > 300) return out.setHex(0x8a7a63); // volcanic rock
  if (h > 120) return out.setHex(0x3d7a33); // high jungle
  const g = 0.42 + 0.2 * fbm2D(h * 0.31, h * 0.17, 2);
  return out.setRGB(0.2 * g + 0.05, 0.56 * g + 0.1, 0.16 * g + 0.03);
}

// Per-pixel grain for the terrain: a near-white noise canvas multiplied over
// the vertex colours, so the ground has crisp texture at every distance —
// vertex colours alone (17 m apart) cannot carry near-field detail.
function makeTerrainDetailTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f2f2f2';
  ctx.fillRect(0, 0, 256, 256);
  let s = 20261127;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  // Soft blotches: darker and lighter patches at a few metres per tile.
  for (let i = 0; i < 220; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    const r = 4 + rnd() * 22;
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    const dark = rnd() > 0.5;
    g.addColorStop(0, dark ? 'rgba(110,110,110,0.16)' : 'rgba(255,255,255,0.14)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  }
  // Fine grain dots.
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(80,80,80,${0.05 + rnd() * 0.12})`;
    ctx.beginPath();
    ctx.arc(rnd() * 256, rnd() * 256, 0.5 + rnd() * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(48, 48);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildIslandTerrain(scene) {
  const segments = 256;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const step = WORLD_SIZE / segments;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    // Slope from finite differences, for rock-vs-grass colouring.
    const hx = terrainHeight(x + step, z) - terrainHeight(x - step, z);
    const hz = terrainHeight(x, z + step) - terrainHeight(x, z - step);
    const slope = clamp(Math.hypot(hx, hz) / (2 * step) / 1.4, 0, 1);
    colorForHeight(h, slope, c);
    // Two layers of mottling so flat grass is not one smooth wash: broad
    // jungle patches plus a fine speckle that reads as texture, not blur.
    const patch = 0.88 + 0.24 * fbm2D(x * 0.0035 + 1.7, z * 0.0035 + 4.2, 2);
    const speck = 0.88 + 0.24 * fbm2D(x * 0.05 + 3.1, z * 0.05 + 8.7, 2);
    const grain = 0.92 + 0.16 * fbm2D(x * 0.15 + 5.9, z * 0.15 + 1.3, 2);
    const j = 0.94 + 0.12 * fbm2D(x * 0.01, z * 0.01, 2);
    const m = patch * speck * grain * j;
    colors[i * 3] = c.r * m;
    colors[i * 3 + 1] = c.g * m;
    colors[i * 3 + 2] = c.b * m;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    map: makeTerrainDetailTexture(),
    vertexColors: true,
    flatShading: true,
    roughness: 0.95,
    metalness: 0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'IslandTerrain';
  scene.add(mesh);
  return mesh;
}

// Subtle streak-and-sparkle texture for the sea, so the water reads as
// water instead of one flat blue sheet. Same canvas feeds the colour map
// and the bump map; the sun catches the bumps as moving sparkle.
function makeSeaTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#14739c';
  ctx.fillRect(0, 0, 256, 256);
  let s = 20261127;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  // Soft lighter streaks, like wind lanes on the water.
  for (let i = 0; i < 90; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    const len = 20 + rnd() * 70;
    const a = rnd() * Math.PI;
    ctx.strokeStyle = rnd() > 0.5 ? 'rgba(190,230,245,0.10)' : 'rgba(8,60,90,0.12)';
    ctx.lineWidth = 1 + rnd() * 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
  // Bright sparkle dots.
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(220,245,255,${0.05 + rnd() * 0.16})`;
    ctx.beginPath();
    ctx.arc(rnd() * 256, rnd() * 256, 0.6 + rnd() * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  return tex;
}

function buildSea(scene) {
  const geo = new THREE.PlaneGeometry(11000, 11000, 96, 96);
  geo.rotateX(-Math.PI / 2);
  const seaTex = makeSeaTexture();
  const mat = new THREE.MeshPhongMaterial({
    map: seaTex,
    bumpMap: seaTex,
    bumpScale: 0.7,
    color: 0xffffff,
    shininess: 180,
    specular: 0xaaddff,
    transparent: true,
    opacity: 0.96,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = SEA_LEVEL;
  mesh.name = 'Sea';
  scene.add(mesh);
  return { mesh, basePositions: geo.attributes.position.array.slice() };
}

function makeCloudTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const blobs = [
    [70, 80, 52], [120, 62, 62], [175, 82, 50], [100, 92, 46], [150, 96, 44], [205, 66, 34],
  ];
  for (const [x, y, r] of blobs) {
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.38)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCloudLayer(scene, seed) {
  const tex = makeCloudTexture();
  const group = new THREE.Group();
  group.name = 'CloudLayer';
  let s = seed;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  // Volumetric clusters: each cloud is 4-7 overlapping sprites at slightly
  // different depths, heights and opacities, so a cloud reads as a body with
  // volume instead of one flat puff. Three bands keep the sky layered.
  const tints = [0xffffff, 0xf5f2ea, 0xe9e5db, 0xffffff];
  for (let c = 0; c < 18; c++) {
    const band = c % 3; // 0 low, 1 mid, 2 high
    const baseY = band === 0 ? 190 + rnd() * 80 : band === 1 ? 290 + rnd() * 100 : 410 + rnd() * 110;
    const ang = rnd() * Math.PI * 2;
    const rad = 300 + rnd() * 2200;
    const cx = Math.cos(ang) * rad;
    const cz = Math.sin(ang) * rad;
    const puffs = 4 + Math.floor(rnd() * 4);
    for (let i = 0; i < puffs; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        opacity: 0.32 + rnd() * 0.48,
        depthWrite: false,
        color: tints[Math.floor(rnd() * tints.length)],
      });
      const spr = new THREE.Sprite(mat);
      spr.position.set(
        cx + (rnd() - 0.5) * 320,
        baseY + (rnd() - 0.5) * 70,
        cz + (rnd() - 0.5) * 320,
      );
      spr.scale.set(200 + rnd() * 340, 70 + rnd() * 110, 1);
      spr.userData.drift = 1.5 + rnd() * 2.5;
      spr.userData.baseOpacity = mat.opacity;
      group.add(spr);
    }
  }
  scene.add(group);
  return group;
}

// Smoke column over the volcano crater: grey puffs rise, spread, fade and
// loop, so the volcano reads as a volcano from any angle — including the
// runway approach, where the peak sits behind Runway 27.
function buildVolcanoSmoke(scene) {
  const tex = makeCloudTexture();
  const group = new THREE.Group();
  group.name = 'VolcanoSmoke';
  const peakY = terrainHeight(VOLCANO.x, VOLCANO.z);
  const puffs = [];
  for (let i = 0; i < 14; i++) {
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      color: 0x8f8f8f,
    });
    const spr = new THREE.Sprite(mat);
    spr.userData.phase = i / 14;
    spr.userData.seed = (i * 0.37) % 1;
    group.add(spr);
    puffs.push(spr);
  }
  scene.add(group);
  return { group, puffs, peakX: VOLCANO.x, peakZ: VOLCANO.z, peakY };
}

function updateVolcanoSmoke(smoke, t) {
  for (const spr of smoke.puffs) {
    const phase = (t * 0.016 + spr.userData.phase) % 1;
    const wob = Math.sin(phase * 9 + spr.userData.seed * 12) * 14;
    spr.position.set(
      smoke.peakX + phase * 90 + wob,
      smoke.peakY + 20 + phase * 300,
      smoke.peakZ + phase * 40,
    );
    const s = 60 + phase * 150;
    spr.scale.set(s, s * 0.55, 1);
    spr.material.opacity = (1 - phase) * 0.55;
  }
}

const SKY_MODES = {
  day: {
    top: new THREE.Color(0x2f7fd0),
    horizon: new THREE.Color(0xcfe8f5),
    sun: new THREE.Color(0xfff3cf),
    sunDir: new THREE.Vector3(0.45, 0.62, 0.35).normalize(),
    fog: new THREE.Color(0xcfe0ea),
    hemiSky: 0xbfdcff,
    hemiGround: 0x3d5c39,
    sunIntensity: 2.1,
  },
  dusk: {
    top: new THREE.Color(0x2a2a6e),
    horizon: new THREE.Color(0xff9a52),
    sun: new THREE.Color(0xffb36b),
    sunDir: new THREE.Vector3(-0.62, 0.16, -0.45).normalize(),
    fog: new THREE.Color(0xe8a06a),
    hemiSky: 0x8a7bb8,
    hemiGround: 0x4a3a34,
    sunIntensity: 1.5,
  },
};

function buildSkyDome(scene) {
  const uniforms = {
    topColor: { value: new THREE.Color(0x2f7fd0) },
    horizonColor: { value: new THREE.Color(0xcfe8f5) },
    sunColor: { value: new THREE.Color(0xfff3cf) },
    sunDirection: { value: new THREE.Vector3(0.45, 0.62, 0.35).normalize() },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 topColor; uniform vec3 horizonColor;
      uniform vec3 sunColor; uniform vec3 sunDirection;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -0.08, 1.0);
        vec3 col = mix(horizonColor, topColor, pow(max(h, 0.0), 0.55));
        float s = max(dot(normalize(vDir), normalize(sunDirection)), 0.0);
        col += sunColor * (pow(s, 350.0) * 1.4 + pow(s, 18.0) * 0.28);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(6000, 24, 16), mat);
  dome.name = 'SkyDome';
  scene.add(dome);
  return { dome, uniforms };
}

// Builds everything static in the world and returns its live handles.
export function createWorld(scene, mode = 'day') {
  const terrain = buildIslandTerrain(scene);
  const sea = buildSea(scene);
  const sky = buildSkyDome(scene);
  const clouds = buildCloudLayer(scene, 20261126);
  const smoke = buildVolcanoSmoke(scene);

  const hemi = new THREE.HemisphereLight(0xbfdcff, 0x3d5c39, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2d8, 2.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -900;
  sun.shadow.camera.right = 900;
  sun.shadow.camera.top = 900;
  sun.shadow.camera.bottom = -900;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 5200;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  scene.add(sun.target);
  scene.fog = new THREE.Fog(0xcfe0ea, 1800, 6500);

  const world = {
    terrain,
    sea: sea.mesh,
    seaBase: sea.basePositions,
    sky,
    clouds,
    smoke,
    hemi,
    sun,
    mode: 'day',
    setTimeOfDay(next) {
      const m = SKY_MODES[next] || SKY_MODES.day;
      this.mode = next in SKY_MODES ? next : 'day';
      sky.uniforms.topColor.value.copy(m.top);
      sky.uniforms.horizonColor.value.copy(m.horizon);
      sky.uniforms.sunColor.value.copy(m.sun);
      sky.uniforms.sunDirection.value.copy(m.sunDir);
      sun.position.copy(m.sunDir).multiplyScalar(2600);
      sun.intensity = m.sunIntensity;
      sun.color.copy(m.sun);
      hemi.color.setHex(m.hemiSky);
      hemi.groundColor.setHex(m.hemiGround);
      scene.fog.color.copy(m.fog);
      scene.background = null;
      // Clouds warm up at dusk; the volcano smoke goes darker and warmer.
      const cloudTint = this.mode === 'dusk' ? 0xffc9a8 : 0xffffff;
      for (const spr of this.clouds.children) spr.material.color.setHex(cloudTint);
      const smokeTint = this.mode === 'dusk' ? 0x7a6a66 : 0x8f8f8f;
      for (const spr of this.smoke.puffs) spr.material.color.setHex(smokeTint);
    },
    update(dt, t, focus) {
      // Gentle sea swell.
      const pos = this.sea.geometry.attributes.position;
      const arr = pos.array;
      const base = this.seaBase;
      for (let i = 0; i < arr.length; i += 3) {
        const bx = base[i];
        const bz = base[i + 2];
        arr[i + 1] =
          Math.sin(bx * 0.008 + t * 0.7) * 0.9 + Math.cos(bz * 0.011 + t * 0.55) * 0.9;
      }
      pos.needsUpdate = true;
      // Clouds drift slowly east.
      for (const spr of this.clouds.children) {
        spr.position.x += spr.userData.drift * dt;
        if (spr.position.x > 2600) spr.position.x = -2600;
      }
      // The volcano keeps smoking.
      updateVolcanoSmoke(this.smoke, t);
      // The shadow frustum follows the aircraft so landings stay crisp.
      if (focus) {
        this.sun.position.set(
          focus.x + 900,
          focus.y + 1500,
          focus.z + 700,
        );
        this.sun.target.position.copy(focus);
        this.sun.target.updateMatrixWorld();
      }
    },
  };
  world.setTimeOfDay(mode);
  return world;
}
