// The pilot's HUD for Langit Nusantara: airspeed, altitude, vertical speed,
// heading tape, attitude indicator, throttle and fuel gauges, score, and the
// mission banner. All DOM + one small canvas, so the instruments stay crisp
// in screenshots.

import { clamp } from './util.js';

function $(id) {
  return document.getElementById(id);
}

function pad(n, w) {
  return String(n).padStart(w, '0');
}

export class Hud {
  constructor() {
    this.els = {
      speed: $('hud-speed'),
      alt: $('hud-alt'),
      vs: $('hud-vs'),
      hdg: $('hud-hdg'),
      tape: $('hud-tape'),
      throttleFill: $('hud-throttle-fill'),
      throttleVal: $('hud-throttle-val'),
      fuelFill: $('hud-fuel-fill'),
      fuelVal: $('hud-fuel-val'),
      hullFill: $('hud-hull-fill'),
      hullVal: $('hud-hull-val'),
      score: $('hud-score'),
      rings: $('hud-rings'),
      objective: $('hud-objective'),
      message: $('hud-message'),
      banner: $('hud-banner'),
      att: $('hud-att'),
    };
    this.attCtx = this.els.att?.getContext('2d');
    this.messageTimer = 0;
    this.lastTapeHeading = -1;
  }

  showMessage(text, seconds = 3) {
    if (!this.els.message) return;
    this.els.message.textContent = text;
    this.els.message.classList.add('visible');
    this.messageTimer = seconds;
  }

  setObjective(text) {
    if (this.els.objective) this.els.objective.textContent = text;
  }

  setBanner(text) {
    if (this.els.banner) this.els.banner.textContent = text;
  }

  // plane: Aircraft; course: Course; state: 'menu'|'flying'|'paused'|...
  update(dt, plane, course, state) {
    if (this.messageTimer > 0) {
      this.messageTimer -= dt;
      if (this.messageTimer <= 0) this.els.message?.classList.remove('visible');
    }
    const els = this.els;
    if (els.speed) els.speed.textContent = String(Math.round(plane.speedKnots));
    if (els.alt) els.alt.textContent = Math.round(plane.altitudeFeet).toLocaleString('en-US');
    const vsFpm = Math.round(plane.verticalSpeed * 196.85);
    if (els.vs) {
      els.vs.textContent = (vsFpm >= 0 ? '+' : '') + vsFpm.toLocaleString('en-US');
      els.vs.classList.toggle('climbing', vsFpm > 100);
      els.vs.classList.toggle('sinking', vsFpm < -100);
    }
    const hdg = Math.round(plane.headingDegrees);
    if (els.hdg) els.hdg.textContent = pad(hdg, 3) + '°';
    this.drawHeadingTape(plane.headingDegrees);
    const thr = Math.round(plane.throttle * 100);
    if (els.throttleFill) els.throttleFill.style.width = thr + '%';
    if (els.throttleVal) els.throttleVal.textContent = thr + '%';
    const fuel = Math.round(plane.fuel * 100);
    if (els.fuelFill) {
      els.fuelFill.style.width = fuel + '%';
      els.fuelFill.classList.toggle('low', fuel < 25);
    }
    if (els.fuelVal) els.fuelVal.textContent = fuel + '%';
    const hull = Math.round(plane.hull * 100);
    if (els.hullFill) {
      els.hullFill.style.width = hull + '%';
      els.hullFill.classList.toggle('low', hull < 30);
    }
    if (els.hullVal) els.hullVal.textContent = hull + '%';
    if (els.score) els.score.textContent = String(course.score).padStart(4, '0');
    if (els.rings) {
      els.rings.textContent = course.freeFly
        ? '— / —'
        : course.ringsPassed + ' / ' + course.rings.length;
    }
    this.drawAttitude(plane);
    if (course.freeFly && state === 'flying') {
      this.setObjective('FREE FLY — EXPLORE KEPULAUAN SENJA');
      return;
    }
    const target = course.targetInfo(plane);
    if (target && state === 'flying') {
      this.setObjective(
        `RING ${target.index}/${course.rings.length} — ${Math.round(target.dist)} m — bearing ${pad(Math.round(((target.bearing % 360) + 360) % 360), 3)}°`,
      );
    } else if (!target && course.ringsPassed >= course.rings.length && state === 'flying') {
      this.setObjective('ALL RINGS CLEAR — LAND ON RUNWAY 27');
    }
  }

  drawHeadingTape(heading) {
    const tape = this.els.tape;
    if (!tape) return;
    const hdg = Math.round(heading);
    if (hdg === this.lastTapeHeading) return;
    this.lastTapeHeading = hdg;
    const points = [];
    for (let d = -60; d <= 60; d += 15) {
      let h = Math.round(heading + d);
      h = ((h % 360) + 360) % 360;
      const label =
        h === 0 ? 'N' : h === 90 ? 'E' : h === 180 ? 'S' : h === 270 ? 'W' : String(h).padStart(3, '0');
      points.push(`<span class="tick${d === 0 ? ' center' : ''}">${label}</span>`);
    }
    tape.innerHTML = points.join('');
  }

  drawAttitude(plane) {
    const ctx = this.attCtx;
    if (!ctx) return;
    const W = 120;
    const H = 120;
    const cx = W / 2;
    const cy = H / 2;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.clip();
    // Sky and ground, rotated by bank and shifted by pitch.
    ctx.translate(cx, cy);
    ctx.rotate(-plane.roll);
    const pitchPx = clamp(plane.pitch * 90, -40, 40);
    ctx.translate(0, pitchPx);
    ctx.fillStyle = '#3f8fd0';
    ctx.fillRect(-70, -130, 140, 130);
    ctx.fillStyle = '#7a5a38';
    ctx.fillRect(-70, 0, 140, 130);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-70, 0);
    ctx.lineTo(70, 0);
    ctx.stroke();
    // Pitch ladder lines.
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1;
    for (const p of [-20, -10, 10, 20]) {
      const y = -p * 2.2;
      ctx.beginPath();
      ctx.moveTo(-18, y);
      ctx.lineTo(18, y);
      ctx.stroke();
    }
    ctx.restore();
    // Fixed wings marker and rim.
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 34, cy);
    ctx.lineTo(cx - 12, cy);
    ctx.moveTo(cx + 12, cy);
    ctx.lineTo(cx + 34, cy);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

// Overlay screens: menu, crash, complete, paused. Buttons call back into main.
export function bindOverlays(callbacks) {
  const show = (id) => {
    for (const other of ['overlay-menu', 'overlay-crash', 'overlay-complete', 'overlay-paused']) {
      document.getElementById(other)?.classList.toggle('hidden', other !== id);
    }
  };
  const hideAll = () => {
    for (const other of ['overlay-menu', 'overlay-crash', 'overlay-complete', 'overlay-paused']) {
      document.getElementById(other)?.classList.add('hidden');
    }
  };
  document.getElementById('btn-fly')?.addEventListener('click', () => callbacks.onFly());
  document.getElementById('btn-fly-free')?.addEventListener('click', () => callbacks.onFlyFree());
  document.getElementById('btn-restart')?.addEventListener('click', () => callbacks.onRestart());
  document.getElementById('btn-again')?.addEventListener('click', () => callbacks.onRestart());
  document.getElementById('btn-resume')?.addEventListener('click', () => callbacks.onResume());
  document.getElementById('btn-menu')?.addEventListener('click', () => callbacks.onMenu());
  return { show, hideAll };
}
