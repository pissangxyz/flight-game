// Langit Nusantara — Island Hopper. Entry for make.fun's best flight game.
// A bush plane, eight golden rings over a volcanic archipelago, and a runway
// to come home to. Keyboard + mouse, offline static files, no network.

import * as THREE from 'three';
import { createWorld } from './terrain.js';
import { buildAircraft, Aircraft } from './aircraft.js';
import { Course } from './course.js';
import { AudioEngine } from './audio.js';
import { Input } from './input.js';
import { Hud, bindOverlays } from './hud.js';
import { clamp, dampFactor, DEG } from './util.js';

const params = new URLSearchParams(window.location.search);
const SHOT = params.get('shot');
const TIME_OF_DAY = params.get('t') === 'dusk' ? 'dusk' : 'day';
const COCKPIT = params.get('cam') === 'cockpit';
const PHOTO_MODE = SHOT !== null;
let timeMode = TIME_OF_DAY;

// Screenshot staging: each shot places the aircraft mid-flight with the
// instruments lit, so the frame is a real render of the running game.
// camBack / camHeight / camLook tune the chase camera per shot when present.
//   Shot 2 lines the runway up with the smoking volcano behind it, from low
//   on the deck; shot 4 parks the plane ~230 m out from ring 3 at sunset,
//   ring high in frame, sun still in it.
const SHOT_PRESETS = {
  1: { pos: [250, 165, 950], yaw: Math.PI, speed: 62, throttle: 0.72, time: 'day' },
  2: {
    pos: [384, 42, 1418],
    yaw: -2.68,
    speed: 48,
    throttle: 0.55,
    time: 'day',
    camBack: 16,
    camHeight: 4.2,
    camLook: 40,
  },
  3: { pos: [-9, 270, 232], yaw: -2.54, speed: 58, throttle: 0.68, time: 'day' },
  4: { pos: [-497, 430, -272], yaw: -2.55, speed: 60, throttle: 0.7, time: 'dusk' },
};

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('game-canvas').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 12000);
camera.position.set(250, 60, 1450);

const world = createWorld(scene, TIME_OF_DAY);
const aircraftMesh = buildAircraft();
scene.add(aircraftMesh.group);
const plane = new Aircraft(aircraftMesh);
const course = new Course(scene);
course.setTimeOfDay(TIME_OF_DAY);
const audio = new AudioEngine();
const input = new Input();
const hud = new Hud();

let state = 'menu'; // menu | flying | paused | crashed | complete
let cameraMode = 'chase'; // chase | cockpit
let elapsed = 0;
let missionTime = 0;
let shotApplied = false;
let refuelShown = false;

const overlays = bindOverlays({
  onFly: () => startFlight(false),
  onFlyFree: () => startFlight(true),
  onRestart: () => restartFlight(),
  onResume: () => resumeFlight(),
  onMenu: () => showMenu(),
});

function showMenu() {
  state = 'menu';
  overlays.show('overlay-menu');
  hud.setBanner('LANGIT NUSANTARA');
}

function startFlight(freeFly = false) {
  audio.ensure();
  course.reset();
  course.setFreeFly(freeFly);
  plane.resetToRunway();
  missionTime = 0;
  state = 'flying';
  overlays.hideAll();
  hud.setBanner('');
  if (freeFly) {
    hud.setObjective('FREE FLY — EXPLORE KEPULAUAN SENJA, NO RINGS');
    hud.showMessage('Free Fly — no rings, no score, just fly. Land on Runway 27 to refuel', 5);
  } else {
    hud.setObjective('TAKE OFF — THROTTLE UP WITH SHIFT, THEN FLY RING 1');
    hud.showMessage('Throttle up with SHIFT — lift off past 65 knots', 5);
  }
}

function restartFlight() {
  startFlight();
}

function resumeFlight() {
  if (state !== 'paused') return;
  state = 'flying';
  overlays.hideAll();
}

function crashFlight(reason) {
  state = 'crashed';
  audio.crash();
  document.getElementById('crash-reason').textContent = reason;
  document.getElementById('crash-score').textContent = String(course.score).padStart(4, '0');
  overlays.show('overlay-crash');
}

function completeFlight() {
  state = 'complete';
  const timeBonus = Math.max(0, 600 - Math.round(missionTime)) * 1;
  const total = course.score + timeBonus;
  document.getElementById('complete-score').textContent = String(total).padStart(4, '0');
  document.getElementById('complete-time').textContent = formatTime(missionTime);
  document.getElementById('complete-detail').textContent =
    `8 rings cleared · landed on Runway 27 · time bonus +${timeBonus}`;
  overlays.show('overlay-complete');
}

function formatTime(s) {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}

input.onPause = () => {
  if (state === 'flying') {
    state = 'paused';
    overlays.show('overlay-paused');
  } else if (state === 'paused') resumeFlight();
};
input.onRestart = () => {
  if (state === 'crashed' || state === 'complete' || state === 'paused') restartFlight();
};
input.onCamera = () => {
  cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase';
};
input.onMute = () => {
  audio.setMuted(!audio.muted);
  hud.showMessage(audio.muted ? 'Sound muted (M to unmute)' : 'Sound on', 2);
};
input.onTimeOfDay = () => {
  timeMode = timeMode === 'day' ? 'dusk' : 'day';
  world.setTimeOfDay(timeMode);
  course.setTimeOfDay(timeMode);
  hud.showMessage(
    timeMode === 'dusk' ? 'Dusk — runway lights on' : 'Daylight — runway lights off',
    2,
  );
};
input.onAnyKey = () => audio.ensure();
window.addEventListener('pointerdown', () => audio.ensure(), { once: true });

function applyShotPreset() {
  const preset = SHOT_PRESETS[SHOT];
  if (!preset || shotApplied) return;
  shotApplied = true;
  world.setTimeOfDay(preset.time);
  course.setTimeOfDay(preset.time);
  plane.place(preset.pos[0], preset.pos[1], preset.pos[2], preset.yaw, preset.speed, preset.throttle);
  course.reset();
  // Pre-pass the rings the shot flies past, so the frame shows progress.
  if (SHOT === '3') {
    course.rings[0].passed = true;
    course.rings[0].torus.material.emissive.setHex(0x20ff70);
    course.rings[0].beam.visible = false;
    course.nextRing = 1;
    course.ringsPassed = 1;
    course.score = 100;
  }
  if (SHOT === '4') {
    course.rings[0].passed = true;
    course.rings[1].passed = true;
    for (const i of [0, 1]) {
      course.rings[i].torus.material.emissive.setHex(0x20ff70);
      course.rings[i].beam.visible = false;
    }
    course.nextRing = 2;
    course.ringsPassed = 2;
    course.score = 200;
  }
  state = 'flying';
  overlays.hideAll();
  hud.setBanner('');
  // Snap the chase camera into place: headless renders run at a low frame
  // rate, so the camera's lerp would otherwise still be catching up when
  // the screenshot is taken, and the plane would sit off-centre.
  const camBack = preset.camBack ?? 17;
  const camHeight = preset.camHeight ?? 5.2;
  camPos
    .copy(plane.position)
    .addScaledVector(plane.forward, -camBack)
    .add(new THREE.Vector3(0, camHeight, 0));
  camera.position.copy(camPos);
}

// Chase camera: settles behind and above the aircraft, rolls with its bank.
const camTarget = new THREE.Vector3();
const camPos = new THREE.Vector3(250, 60, 1450);
function updateCamera(dt) {
  const fwd = plane.forward;
  if (cameraMode === 'cockpit') {
    camPos.copy(plane.position).addScaledVector(fwd, 2.2);
    camPos.y += 1.15;
    camera.position.copy(camPos);
    camTarget.copy(plane.position).addScaledVector(fwd, 60);
    camTarget.y += 0.4;
    camera.lookAt(camTarget);
    camera.rotateZ(plane.roll * 0.5);
    return;
  }
  const desired = new THREE.Vector3()
    .copy(plane.position)
    .addScaledVector(fwd, -(PHOTO_MODE && SHOT_PRESETS[SHOT]?.camBack ? SHOT_PRESETS[SHOT].camBack : 17))
    .add(
      new THREE.Vector3(
        0,
        PHOTO_MODE && SHOT_PRESETS[SHOT]?.camHeight ? SHOT_PRESETS[SHOT].camHeight : 5.2,
        0,
      ),
    );
  camPos.lerp(desired, dampFactor(4.5, dt));
  camera.position.copy(camPos);
  camTarget
    .copy(plane.position)
    .addScaledVector(
      fwd,
      PHOTO_MODE && SHOT_PRESETS[SHOT]?.camLook ? SHOT_PRESETS[SHOT].camLook : 34,
    );
  camTarget.y += 1.2;
  camera.lookAt(camTarget);
  camera.rotateZ(plane.roll * 0.32);
  const targetFov = 62 + clamp(plane.speed / 92, 0, 1) * 10;
  if (Math.abs(camera.fov - targetFov) > 0.4) {
    camera.fov += (targetFov - camera.fov) * dampFactor(3, dt);
    camera.updateProjectionMatrix();
  }
}

function autopilot(dt) {
  // Photo mode: gentle level flight straight ahead, so the frame is stable
  // no matter when the screenshot is taken.
  return {
    pitch: clamp(-plane.pitch * 2.2, -0.4, 0.4),
    roll: clamp(-plane.roll * 2.2, -0.4, 0.4),
    throttleDelta: plane.throttle < 0.68 ? 0.4 : 0,
  };
}

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;

  if (state === 'flying') {
    missionTime += dt;
    const ctrl = PHOTO_MODE
      ? autopilot(dt)
      : { pitch: input.pitch, roll: input.roll, throttleDelta: input.throttleDelta };
    const result = plane.step(dt, ctrl, course.runway);
    const event = course.update(dt, elapsed, plane);
    if (event?.type === 'ring') {
      audio.chime();
      hud.showMessage(`RING ${event.index} CLEAR — +100`, 2.5);
    }
    const hard = plane.hardLanding;
    plane.hardLanding = 0;
    if (event?.type === 'landed' && course.landedAfterRings) {
      audio.thud();
      completeFlight();
    } else if (result === 'landed' && !course.landedAfterRings && plane.grounded) {
      if (!refuelShown) {
        refuelShown = true;
        plane.fuel = 1;
        hud.showMessage(
          hard > 0
            ? `HARD LANDING — AIRFRAME DAMAGED, HULL ${Math.round(plane.hull * 100)}% — fuel topped up`
            : 'TOUCHDOWN — fuel topped up',
          3,
        );
      } else if (hard > 0) {
        hud.showMessage(
          `HARD LANDING — AIRFRAME DAMAGED, HULL ${Math.round(plane.hull * 100)}%`,
          3,
        );
      }
    }
    if (!plane.grounded) refuelShown = false;
    if (result === 'crashed') crashFlight(plane.crashReason);
    audio.setFlight(plane.throttle, clamp(plane.speed / 92, 0, 1));
  }

  world.update(dt, elapsed, plane.position);
  updateCamera(dt);
  hud.update(dt, plane, course, state);
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

if (PHOTO_MODE) {
  if (COCKPIT) cameraMode = 'cockpit';
  applyShotPreset();
} else {
  showMenu();
}
animate();

// Exposed for debugging and for the screenshot harness.
window.__game = { plane, course, world, state: () => state };
