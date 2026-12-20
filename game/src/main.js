// Aurora Thermal — flight model, mission logic and scoring.
// A glider with no engine: pitch trades speed for altitude, thermals give
// altitude back, five beacons must be photographed, then land on the ice.

import { BEACONS, DIFFICULTIES, RUNWAY, START, onRunway, terrainHeight, thermalLiftAt }
  from "./world.js";
import { PilotInput } from "./input.js";
import { SoundBank } from "./audio.js";
import { Renderer, menuRegions, endRegions } from "./render.js";
import { buildForest, buildStars } from "./world.js";

const canvas = document.getElementById("game");
const statusEl = document.getElementById("status");
const renderer = new Renderer(canvas, buildForest(), buildStars());
const sound = new SoundBank();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener("resize", resize);
resize();

const game = {
  mode: "menu",
  time: 0,
  difficultyIndex: 1,
  difficulties: DIFFICULTIES,
  camera: "chase",
  bestScore: Number(localStorage.getItem("aurora-thermal-best") || 0),
  photos: BEACONS.map(() => false),
  photoPoints: [],
  score: 0,
  message: "",
  subMessage: "",
  messageUntil: 0,
  flash: 0,
  shake: 0,
  result: null,
};

function resetFlight() {
  const diff = DIFFICULTIES[game.difficultyIndex];
  game.difficulty = diff;
  Object.assign(game, {
    x: START.x, z: START.z, alt: START.alt,
    heading: START.headingDeg * Math.PI / 180,
    speedKmh: START.speedKmh, bank: 0, pitch: 0, pitchVis: 0,
    vario: 0, lift: 0, hull: 100, stall: false,
    timerLeft: diff.seconds, elapsed: 0,
    photos: BEACONS.map(() => false), photoPoints: [],
    score: 0, objectiveIndex: 0, landed: false, crashed: false,
    scrapeCooldown: 0, stallCooldown: 0, varioCooldown: 0, result: null,
  });
  game.wind = { speed: diff.wind, x: diff.wind * 0.6, z: diff.wind * 0.25 };
  say("Photograph the five beacons", "Follow the arrow · ride the green thermals to climb");
}

function say(message, sub = "", seconds = 3.4) {
  game.message = message;
  game.subMessage = sub;
  game.messageUntil = game.time + seconds;
  statusEl.textContent = message + (sub ? ". " + sub : "");
}

function startFlight() {
  sound.ensure();
  sound.click();
  resetFlight();
  game.mode = "flying";
}

function currentTarget() {
  if (game.objectiveIndex < BEACONS.length) {
    const b = BEACONS[game.objectiveIndex];
    return { kind: "beacon", x: b.x, z: b.z, alt: b.alt, name: b.name };
  }
  return { kind: "runway", x: RUNWAY.x, z: RUNWAY.z + 120, alt: RUNWAY.elevation + 60,
    name: "Ice Runway 36" };
}

function objectiveInfo() {
  const target = currentTarget();
  const dx = target.x - game.x;
  const dz = target.z - game.z;
  const dist = Math.hypot(dx, dz);
  const bearing = Math.atan2(dx, -dz);
  const bearingDiff = wrapAngle(bearing - game.heading);
  const altDiff = target.alt - game.alt;
  let inRange = false;
  let action = "";
  let detail = "";
  if (target.kind === "beacon") {
    inRange = dist < 340 && Math.abs(altDiff) < 300;
    action = "📷 SPACE / CLICK — PHOTOGRAPH";
    detail = `${Math.round(dist)} m · ${altDiff > 25 ? "climb " + Math.round(altDiff) + " m"
      : altDiff < -25 ? "descend " + Math.round(-altDiff) + " m" : "altitude good"}`;
  } else {
    inRange = dist < 1500;
    action = "FINAL APPROACH — B brake · land slow & centred";
    detail = `${Math.round(dist)} m · field elev ${RUNWAY.elevation} m · you ${Math.round(game.alt)} m`;
  }
  return {
    kicker: target.kind === "beacon"
      ? `SURVEY BEACON ${game.objectiveIndex + 1} OF ${BEACONS.length}` : "FINAL APPROACH",
    label: target.name, detail, action, inRange, bearingDiff, dist, altDiff, target,
  };
}

function takePhoto() {
  if (game.mode !== "flying") return;
  const info = objectiveInfo();
  sound.ensure();
  if (info.target.kind !== "beacon") {
    say("Save the film for the landing", "All five beacons are photographed", 1.8);
    return;
  }
  sound.shutter();
  game.flash = 0.9;
  if (!info.inRange) {
    say("Too far for a sharp frame", "Get within 340 m and near the beacon altitude", 2.2);
    return;
  }
  const centering = clamp(1 - info.dist / 340, 0, 1);
  const altitude = clamp(1 - Math.abs(info.altDiff) / 300, 0, 1);
  const perfect = centering > 0.62 && altitude > 0.72;
  const points = Math.round(420 + centering * 380 + altitude * 200);
  game.photos[game.objectiveIndex] = true;
  game.photoPoints.push(points);
  game.score += points;
  sound.photoGood(perfect);
  game.objectiveIndex++;
  if (game.objectiveIndex >= BEACONS.length) {
    say("Survey complete — land on the ice runway", "Head for the lit strip · brake with B on final", 4.2);
  } else {
    say(`${perfect ? "Perfect frame" : "Beacon photographed"} +${points}`,
      `Next: ${BEACONS[game.objectiveIndex].name}`, 3);
  }
}

function finish(kind, detail) {
  const diff = DIFFICULTIES[game.difficultyIndex];
  const photoScore = game.photoPoints.reduce((a, b) => a + b, 0);
  let landingScore = 0;
  let timeScore = 0;
  let hullScore = Math.round(game.hull * 4);
  if (kind === "landed") {
    const centre = clamp(1 - Math.abs(game.x - RUNWAY.x) / (RUNWAY.width / 2), 0, 1);
    const gentle = clamp(1 - Math.max(0, game.touchdownSpeed - 78) / 70, 0, 1);
    landingScore = Math.round(900 + centre * 700 + gentle * 700);
    timeScore = Math.round(Math.max(0, game.timerLeft) * 6);
  }
  if (kind === "crashed") hullScore = 0;
  const total = Math.round((photoScore + landingScore + timeScore + hullScore) * diff.mult);
  game.score = total;
  let rating = "D";
  if (total >= 7800) rating = "S";
  else if (total >= 6200) rating = "A";
  else if (total >= 4600) rating = "B";
  else if (total >= 2800) rating = "C";
  if (kind !== "landed" && (rating === "S" || rating === "A")) rating = "B";
  const ratingColor = { S: "#ffd678", A: "#7dffce", B: "#8fd0ff", C: "#ffb3e2", D: "#ff9a8a" }[rating];
  const titles = {
    landed: "Touchdown on the ice",
    crashed: "The snow wins this one",
    timeout: "Night window closed",
  };
  game.result = {
    kicker: `${diff.label.toUpperCase()} · ×${diff.mult} SCORE`,
    title: titles[kind],
    rating, ratingColor, score: total,
    lines: [
      [`Beacons photographed (${game.photoPoints.length}/5)`, String(photoScore)],
      [kind === "landed" ? `Landing (${Math.round(game.touchdownSpeed)} km/h)` : "Landing", String(landingScore)],
      ["Time remaining bonus", String(timeScore)],
      ["Airframe intact bonus", String(hullScore)],
      ["Flight time", `${Math.floor(game.elapsed / 60)}:${String(Math.floor(game.elapsed % 60)).padStart(2, "0")}`],
      ["Detail", detail],
    ],
  };
  game.mode = "ended";
  if (total > game.bestScore) {
    game.bestScore = total;
    localStorage.setItem("aurora-thermal-best", String(total));
  }
  statusEl.textContent = `${titles[kind]}. Rating ${rating}, ${total} points.`;
}

function stepFlight(dt) {
  const axes = input.axes(canvas.width, canvas.height);
  const diff = DIFFICULTIES[game.difficultyIndex];
  game.elapsed += dt;
  game.timerLeft -= dt;
  if (game.timerLeft <= 0) { finish("timeout", "Dawn survey window ended"); return; }

  // Bank and turn: a steeper bank turns faster but costs sink.
  const targetBank = axes.bank;
  game.bank += (targetBank - game.bank) * Math.min(1, dt * 3.2);
  const turnRate = game.bank * 0.62 * clamp(120 / game.speedKmh, 0.55, 1.5);
  game.heading = wrapAngle(game.heading + turnRate * dt);

  // Pitch trades speed and altitude (energy management is the game).
  game.pitch += (axes.pitch - game.pitch) * Math.min(1, dt * 2.6);
  game.pitchVis = game.pitch;
  const speedMs = game.speedKmh / 3.6;
  const stallSpeed = 64 + Math.abs(game.bank) * 14;
  game.stall = game.speedKmh < stallSpeed;
  let climb = game.pitch * speedMs * 0.34;
  climb -= 1.05 + Math.abs(game.bank) * 0.95;              // glider sink
  climb -= Math.max(0, game.speedKmh - 150) * 0.028;       // drag at speed
  if (axes.brake) climb -= 2.6;
  if (game.stall) climb -= 5.5;
  const { lift } = thermalLiftAt(game.x, game.z, game.alt);
  game.lift = lift;
  climb += lift;
  game.vario += (climb - game.vario) * Math.min(1, dt * 3);
  game.alt += climb * dt;

  let accel = -game.pitch * 26 - 2.2;                      // gravity along the path
  accel -= Math.max(0, game.speedKmh - 140) * 0.16;
  accel += Math.max(0, 92 - game.speedKmh) * 0.1;
  if (axes.brake) accel -= 17;
  if (game.stall) accel += 13;                             // nose drops, speed returns
  game.speedKmh = clamp(game.speedKmh + accel * dt, 42, 198);
  if (game.speedKmh > 184) {
    game.hull -= dt * 2.4;                                 // flutter past redline
    game.shake = Math.max(game.shake, 0.35);
  }

  // Wind: steady drift plus gusts that grow with difficulty.
  const gust = Math.sin(game.time * 0.9) * diff.gust + Math.sin(game.time * 2.7) * diff.gust * 0.4;
  game.wind = {
    speed: diff.wind + Math.abs(gust),
    x: (diff.wind * 0.6 + gust) * 0.55,
    z: diff.wind * 0.22,
  };
  game.x += (Math.sin(game.heading) * speedMs + game.wind.x) * dt;
  game.z += (-Math.cos(game.heading) * speedMs + game.wind.z) * dt;
  game.x = clamp(game.x, -3400, 3400);
  game.z = clamp(game.z, -5600, 1400);
  game.alt = Math.min(game.alt, 1750);
  game.energy = clamp((game.alt - 120) / 1100 * 0.65 + (game.speedKmh - 50) / 150 * 0.35, 0, 1);

  // Sounds that teach the pilot: variometer in lift, stall horn.
  game.varioCooldown -= dt;
  if (lift > 1.4 && game.varioCooldown <= 0) {
    sound.thermalTick(lift);
    game.varioCooldown = clamp(0.85 - lift * 0.06, 0.24, 0.85);
  }
  game.stallCooldown -= dt;
  if (game.stall && game.stallCooldown <= 0) {
    sound.stall();
    game.stallCooldown = 1.5;
  }
  sound.setWind(game.speedKmh, true);

  // Ground contact: a gentle arrival on the strip is a landing, else damage.
  const ground = terrainHeight(game.x, game.z);
  game.scrapeCooldown -= dt;
  if (game.alt <= ground + 2) {
    const headingDeg = ((game.heading * 180 / Math.PI) % 360 + 360) % 360;
    const aligned = headingDeg < 38 || headingDeg > 322 || (headingDeg > 142 && headingDeg < 218);
    if (onRunway(game.x, game.z, 6) && aligned && game.speedKmh < 152 && game.vario > -7.5) {
      game.touchdownSpeed = game.speedKmh;
      game.alt = RUNWAY.elevation + 2;
      const soft = game.speedKmh < 108 && game.vario > -3.2;
      sound.touchdown(soft);
      game.shake = soft ? 0.18 : 0.55;
      finish("landed", soft ? "Feather-soft arrival" : "Firm but safe arrival");
      return;
    }
    if (game.speedKmh < 96 || game.vario < -8 || Math.abs(game.bank) > 0.72) {
      sound.scrape();
      game.shake = 1;
      game.hull = Math.max(0, game.hull - 55);
      finish("crashed", onRunway(game.x, game.z, 30)
        ? "Arrived too fast or crooked" : "Terrain strike in the valley");
      return;
    }
    if (game.scrapeCooldown <= 0) {
      game.hull -= 16;
      game.scrapeCooldown = 1.1;
      sound.scrape();
      game.shake = 0.8;
      say("Snow scrape — climb away", "Find a thermal or trade speed for height", 2.4);
      if (game.hull <= 0) { finish("crashed", "Airframe gave up"); return; }
    }
    game.alt = ground + 26;
    game.speedKmh = Math.max(78, game.speedKmh - 16);
  }
}

const input = new PilotInput(canvas, {
  onKey(key) {
    sound.ensure();
    if (game.mode === "menu") {
      if (key === "1" || key === "2" || key === "3") {
        game.difficultyIndex = Number(key) - 1;
        sound.click();
      } else if (key === "enter" || key === " ") startFlight();
      return;
    }
    if (key === "m") { say(sound.toggleMute() ? "Sound off" : "Sound on", "", 1.4); return; }
    if (key === "c" && game.mode === "flying") {
      game.camera = game.camera === "chase" ? "cockpit" : "chase";
      say(game.camera === "cockpit" ? "Cockpit view" : "Chase view", "", 1.4);
      return;
    }
    if ((key === "p" || key === "escape") && (game.mode === "flying" || game.mode === "paused")) {
      game.mode = game.mode === "flying" ? "paused" : "flying";
      return;
    }
    if (key === "r" && game.mode !== "menu") { startFlight(); return; }
    if (key === " " && game.mode === "flying") takePhoto();
    if (key === "enter" && game.mode === "ended") startFlight();
  },
  onPointerDown(point, pointerType) {
    sound.ensure();
    const w = canvas.width, h = canvas.height;
    if (game.mode === "menu") {
      for (const region of menuRegions(w, h)) {
        if (point.x >= region.x && point.x <= region.x + region.w
          && point.y >= region.y && point.y <= region.y + region.h) {
          if (region.id === "start") startFlight();
          else { game.difficultyIndex = Number(region.id.slice(4)); sound.click(); }
          return;
        }
      }
      return;
    }
    if (game.mode === "ended") {
      for (const region of endRegions(w, h)) {
        if (point.x >= region.x && point.x <= region.x + region.w
          && point.y >= region.y && point.y <= region.y + region.h) startFlight();
      }
      return;
    }
    if (game.mode === "flying" && pointerType === "mouse") takePhoto();
  },
});

resetFlight();
game.mode = "menu";
game.objective = objectiveInfo();

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  game.time += dt;
  if (game.mode === "menu") {
    game.heading = Math.sin(game.time * 0.07) * 0.34;
    game.bank = Math.sin(game.time * 0.07 + 0.6) * 0.3;
    game.alt = START.alt + Math.sin(game.time * 0.4) * 14;
    game.speedKmh = 128;
    game.vario = Math.cos(game.time * 0.4) * 1.4;
    game.lift = 2.4;
    game.timerLeft = DIFFICULTIES[game.difficultyIndex].seconds;
    game.energy = 0.72;
    game.wind = { speed: 3.1, x: 1.6, z: 0.7 };
  } else if (game.mode === "flying") {
    stepFlight(dt);
  }
  if (game.time > game.messageUntil) { game.message = ""; game.subMessage = ""; }
  game.flash = Math.max(0, game.flash - dt * 2.6);
  game.shake = Math.max(0, game.shake - dt * 1.8);
  game.objective = objectiveInfo();
  renderer.draw(game);
}
requestAnimationFrame(frame);

// A read-only snapshot for automated play-testing and screenshots.
window.__aurora = {
  state: () => ({
    mode: game.mode,
    x: Math.round(game.x), z: Math.round(game.z), alt: Math.round(game.alt),
    headingDeg: Math.round(((game.heading * 180 / Math.PI) % 360 + 360) % 360),
    speedKmh: Math.round(game.speedKmh), vario: Number(game.vario.toFixed(2)),
    lift: Number(game.lift.toFixed(2)), hull: Math.round(game.hull),
    score: game.score, photos: game.photos.slice(),
    objective: { label: game.objective.label, dist: Math.round(game.objective.dist),
      inRange: game.objective.inRange,
      bearingDiffDeg: Math.round(game.objective.bearingDiff * 180 / Math.PI),
      altDiff: Math.round(game.objective.altDiff) },
    timerLeft: Math.round(game.timerLeft),
    rating: game.result ? game.result.rating : null,
    resultScore: game.result ? game.result.score : null,
  }),
};
