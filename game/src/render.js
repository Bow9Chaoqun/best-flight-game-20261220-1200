// Aurora Thermal — chase/cockpit renderer: aurora sky, snow valley, lit
// instruments and HUD. Pure canvas 2D, projected from the world each frame.

import { BEACONS, RUNWAY, THERMALS, terrainHeight, onRunway } from "./world.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function menuRegions(w, h) {
  const bw = Math.min(430, w * 0.42);
  const x = w * 0.055;
  const regions = [];
  for (let i = 0; i < 3; i++) {
    regions.push({ id: "diff" + i, x, y: h * 0.585 + i * 46, w: bw * 0.62, h: 38 });
  }
  regions.push({ id: "start", x, y: h * 0.585 + 3 * 46 + 12, w: bw * 0.62, h: 52 });
  return regions;
}

export function endRegions(w, h) {
  return [{ id: "restart", x: w / 2 - 150, y: h * 0.78, w: 300, h: 52 }];
}

export class Renderer {
  constructor(canvas, forest, stars) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.forest = forest;
    this.stars = stars;
  }

  draw(s) {
    const { ctx } = this;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const shakeX = s.shake ? (Math.random() - 0.5) * s.shake * 14 : 0;
    const shakeY = s.shake ? (Math.random() - 0.5) * s.shake * 10 : 0;
    ctx.save();
    ctx.translate(shakeX, shakeY);
    this.sky(s, w, h);
    const cam = this.camera(s, w, h);
    this.terrain(s, cam, w, h);
    this.runway(s, cam);
    this.thermals(s, cam);
    this.trees(s, cam);
    this.beacons(s, cam);
    ctx.restore();
    if (s.mode !== "menu") {
      if (s.camera === "cockpit") this.cockpit(s, w, h);
      else this.glider(s, w, h);
      this.hud(s, w, h);
    }
    if (s.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${Math.min(0.85, s.flash)})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (s.mode === "menu") this.menu(s, w, h);
    if (s.mode === "paused") this.centerCard(w, h, "PAUSED", "P or Esc to resume · R to restart");
    if (s.mode === "ended") this.endScreen(s, w, h);
  }

  camera(s, w, h) {
    const fx = Math.sin(s.heading);
    const fz = -Math.cos(s.heading);
    const back = s.camera === "cockpit" ? 2 : 42;
    const camX = s.x - fx * back;
    const camZ = s.z - fz * back;
    const camY = s.alt + (s.camera === "cockpit" ? 3 : 13);
    const horizon = h * (0.46 + s.pitchVis * 0.16 + s.bank * 0.0);
    const focal = h * 0.92;
    const project = (x, y, z) => {
      const dx = x - camX;
      const dz = z - camZ;
      const f = dx * fx + dz * fz;
      const r = dx * (-fz) + dz * fx;
      if (f < 4) return null;
      return {
        x: w / 2 + (r / f) * focal,
        y: horizon - ((y - camY) / f) * focal,
        f, r, scale: focal / f,
      };
    };
    return { project, fx, fz, camX, camZ, camY, horizon, focal };
  }

  sky(s, w, h) {
    const { ctx } = this;
    const g = ctx.createLinearGradient(0, 0, 0, h * 0.72);
    g.addColorStop(0, "#040b24");
    g.addColorStop(0.45, "#0a2450");
    g.addColorStop(0.78, "#155e6e");
    g.addColorStop(1, "#2b7f7a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (const star of this.stars) {
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(s.time * 0.7 + star.tw));
      ctx.globalAlpha = tw * 0.9;
      ctx.fillStyle = "#eaf4ff";
      ctx.beginPath();
      ctx.arc(star.x * w, star.y * h, star.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Moon with halo, fixed to the north-east sky.
    const mx = w * 0.67 - Math.sin(s.heading) * w * 0.12;
    const my = h * 0.14;
    const halo = ctx.createRadialGradient(mx, my, 8, mx, my, 130);
    halo.addColorStop(0, "rgba(220,238,255,0.5)");
    halo.addColorStop(1, "rgba(220,238,255,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(mx - 140, my - 140, 280, 280);
    ctx.fillStyle = "#f2f7ff";
    ctx.beginPath(); ctx.arc(mx, my, 30, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(170,195,225,0.55)";
    for (const [ox, oy, r] of [[-9, -6, 6], [8, 9, 4.5], [12, -11, 3.4]]) {
      ctx.beginPath(); ctx.arc(mx + ox, my + oy, r, 0, Math.PI * 2); ctx.fill();
    }
    this.aurora(s, w, h);
  }

  aurora(s, w, h) {
    const { ctx } = this;
    const bands = [
      { y: 0.055, amp: 34, color: "rgba(84,255,178,", phase: 0 },
      { y: 0.115, amp: 44, color: "rgba(64,224,255,", phase: 2.1 },
      { y: 0.175, amp: 28, color: "rgba(186,120,255,", phase: 4.0 },
    ];
    for (const band of bands) {
      for (let layer = 0; layer < 3; layer++) {
        ctx.beginPath();
        const baseY = h * band.y + layer * 16;
        for (let x = -40; x <= w + 40; x += 26) {
          const sway = Math.sin(x * 0.0035 + s.time * 0.22 + band.phase) * band.amp
            + Math.sin(x * 0.011 - s.time * 0.13 + band.phase) * 13;
          const y = baseY + sway + Math.sin(s.heading) * 20;
          if (x === -40) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        for (let x = w + 40; x >= -40; x -= 26) {
          const sway = Math.sin(x * 0.0035 + s.time * 0.22 + band.phase) * band.amp;
          ctx.lineTo(x, baseY + sway + 52 + layer * 22);
        }
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, baseY - 30, 0, baseY + 150);
        grad.addColorStop(0, band.color + (0.30 - layer * 0.08) + ")");
        grad.addColorStop(1, band.color + "0)");
        ctx.fillStyle = grad;
        ctx.fill();
      }
      // Curtain rays.
      ctx.strokeStyle = band.color + "0.13)";
      ctx.lineWidth = 5;
      for (let x = 30; x < w; x += 54) {
        const sway = Math.sin(x * 0.0035 + s.time * 0.22 + band.phase) * band.amp;
        ctx.beginPath();
        ctx.moveTo(x, h * band.y + sway);
        ctx.lineTo(x + 14, h * band.y + sway + 68);
        ctx.stroke();
      }
    }
  }

  groundColor(x, z, height, dist) {
    const fog = clamp(dist / 4200, 0, 1);
    let rgb;
    if (onRunway(x, z, 26)) rgb = [38, 52, 74];
    else if (((x + 980) / 560) ** 2 + ((z + 1750) / 950) ** 2 < 1) rgb = [126, 196, 216];
    else if (height > 470) rgb = [196, 218, 244];
    else if (height > 300) rgb = [112, 140, 178];
    else if (height > 190) rgb = [96, 146, 148];
    else rgb = [82, 140, 138];
    const shade = 0.93 + 0.07 * Math.sin(x * 0.004 + z * 0.003);
    const mix = (c, target) => Math.round(lerp(c * shade, target, fog * 0.72));
    return `rgb(${mix(rgb[0], 74)},${mix(rgb[1], 116)},${mix(rgb[2], 138)})`;
  }

  terrain(s, cam, w, h) {
    const { ctx } = this;
    const rows = [];
    let d = 55;
    while (d < 4600) { rows.push(d); d *= 1.24; }
    rows.push(5200);
    const cols = 34;
    const grid = rows.map((dist) => {
      const pts = [];
      for (let i = 0; i <= cols; i++) {
        const r = (i / cols - 0.5) * dist * 2.05;
        const x = cam.camX + cam.fx * dist + (-cam.fz) * r;
        const z = cam.camZ + cam.fz * dist + cam.fx * r;
        const y = terrainHeight(x, z);
        pts.push({ p: cam.project(x, y, z), x, z, y });
      }
      return pts;
    });
    for (let ri = grid.length - 2; ri >= 0; ri--) {
      for (let ci = 0; ci < cols; ci++) {
        const a = grid[ri][ci], b = grid[ri][ci + 1];
        const c = grid[ri + 1][ci + 1], e = grid[ri + 1][ci];
        if (!a.p || !b.p || !c.p || !e.p) continue;
        const cx = (a.x + c.x) / 2, cz = (a.z + c.z) / 2;
        const cy = (a.y + c.y) / 2;
        ctx.fillStyle = this.groundColor(cx, cz, cy, rows[ri]);
        ctx.beginPath();
        ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y);
        ctx.lineTo(c.p.x, c.p.y); ctx.lineTo(e.p.x, e.p.y);
        ctx.closePath(); ctx.fill();
      }
    }
    // Snow sparkle near the ground track.
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    for (let i = 0; i < 46; i++) {
      const dist = 90 + ((i * 173 + Math.floor(s.time * 22)) % 900);
      const r = Math.sin(i * 39.7) * dist * 0.85;
      const x = cam.camX + cam.fx * dist + (-cam.fz) * r;
      const z = cam.camZ + cam.fz * dist + cam.fx * r;
      const p = cam.project(x, terrainHeight(x, z) + 1, z);
      if (p) ctx.fillRect(p.x, p.y, 2, 2);
    }
  }

  runway(s, cam) {
    const { ctx } = this;
    const hw = RUNWAY.width / 2, hl = RUNWAY.length / 2;
    const corners = [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]]
      .map(([ox, oz]) => cam.project(RUNWAY.x + ox, RUNWAY.elevation + 1, RUNWAY.z + oz));
    if (corners.some((p) => !p)) return;
    ctx.fillStyle = "#22314a";
    ctx.beginPath();
    corners.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(190,225,255,0.85)";
    ctx.lineWidth = Math.max(1, corners[2].scale * 1.4);
    ctx.stroke();
    // Centreline dashes and threshold bars.
    ctx.fillStyle = "#eef6ff";
    for (let oz = -hl + 40; oz < hl - 20; oz += 76) {
      const a = cam.project(RUNWAY.x - 1.6, RUNWAY.elevation + 1.4, RUNWAY.z + oz);
      const b = cam.project(RUNWAY.x + 1.6, RUNWAY.elevation + 1.4, RUNWAY.z + oz);
      const c = cam.project(RUNWAY.x + 1.6, RUNWAY.elevation + 1.4, RUNWAY.z + oz + 34);
      const e = cam.project(RUNWAY.x - 1.6, RUNWAY.elevation + 1.4, RUNWAY.z + oz + 34);
      if (!a || !b || !c || !e) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(e.x, e.y);
      ctx.closePath(); ctx.fill();
    }
    // Edge lights, PAPI and approach strobes.
    for (let oz = -hl; oz <= hl; oz += 63) {
      for (const side of [-1, 1]) {
        const p = cam.project(RUNWAY.x + side * (hw + 4), RUNWAY.elevation + 2, RUNWAY.z + oz);
        if (!p) continue;
        const r = clamp(p.scale * 2.4, 1.2, 7);
        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.4);
        glow.addColorStop(0, "rgba(255,214,120,0.95)");
        glow.addColorStop(1, "rgba(255,214,120,0)");
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.4, 0, Math.PI * 2); ctx.fill();
      }
    }
    for (let i = 0; i < 4; i++) {
      const p = cam.project(RUNWAY.x - hw - 16 - i * 7, RUNWAY.elevation + 3, RUNWAY.z + hl - 90);
      if (!p) continue;
      ctx.fillStyle = i < 2 ? "#ff5a5a" : "#ffffff";
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 2, 1.4, 6), 0, Math.PI * 2); ctx.fill();
    }
    const strobe = (Math.sin(s.time * 5) > 0.55);
    if (strobe) {
      for (let oz = hl + 60; oz < hl + 420; oz += 90) {
        const p = cam.project(RUNWAY.x, RUNWAY.elevation + 3, RUNWAY.z + oz);
        if (!p) continue;
        ctx.fillStyle = "rgba(255,255,255,0.95)";
        ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 2.6, 1.5, 8), 0, Math.PI * 2); ctx.fill();
      }
    }
    // Hangar + windsock beside the strip.
    this.box(cam, RUNWAY.x + 130, RUNWAY.z + 120, 70, 22, 46, "#31435f", "#7dffce");
    this.box(cam, RUNWAY.x + 150, RUNWAY.z - 40, 52, 16, 36, "#2a3a54", "#ffd678");
    const sockBase = cam.project(RUNWAY.x - hw - 34, RUNWAY.elevation, RUNWAY.z + 160);
    const sockTop = cam.project(RUNWAY.x - hw - 34, RUNWAY.elevation + 15, RUNWAY.z + 160);
    if (sockBase && sockTop) {
      ctx.strokeStyle = "#dbe9ff"; ctx.lineWidth = Math.max(1, sockTop.scale);
      ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
      const wave = Math.sin(s.time * 6) * 3 * sockTop.scale;
      ctx.fillStyle = "#ff9a3d";
      ctx.beginPath();
      ctx.moveTo(sockTop.x, sockTop.y);
      ctx.lineTo(sockTop.x + s.wind.x * 4 * sockTop.scale, sockTop.y + wave);
      ctx.lineTo(sockTop.x, sockTop.y + 4 * sockTop.scale);
      ctx.closePath(); ctx.fill();
    }
  }

  box(cam, x, z, width, height, depth, color, trim) {
    const { ctx } = this;
    const base = terrainHeight(x, z);
    const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => ({
      lo: cam.project(x + sx * width / 2, base, z + sz * depth / 2),
      hi: cam.project(x + sx * width / 2, base + height, z + sz * depth / 2),
    }));
    if (pts.some((p) => !p.lo || !p.hi)) return;
    ctx.fillStyle = color;
    for (let i = 0; i < 4; i++) {
      const a = pts[i], b = pts[(i + 1) % 4];
      ctx.beginPath();
      ctx.moveTo(a.lo.x, a.lo.y); ctx.lineTo(b.lo.x, b.lo.y);
      ctx.lineTo(b.hi.x, b.hi.y); ctx.lineTo(a.hi.x, a.hi.y);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = trim;
    ctx.beginPath();
    pts.forEach((p, i) => i ? ctx.lineTo(p.hi.x, p.hi.y) : ctx.moveTo(p.hi.x, p.hi.y));
    ctx.closePath(); ctx.globalAlpha = 0.32; ctx.fill(); ctx.globalAlpha = 1;
  }

  thermals(s, cam) {
    const { ctx } = this;
    for (const t of THERMALS) {
      const ground = terrainHeight(t.x, t.z);
      for (let i = 0; i < 7; i++) {
        const rise = ((s.time * 26 + i * 120) % 840);
        const y = ground + 30 + rise;
        const radius = t.radius * (0.35 + rise / 1500);
        const center = cam.project(t.x, y, t.z);
        if (!center || center.f > 3400) continue;
        const rx = radius * center.scale;
        const ry = rx * 0.16;
        ctx.strokeStyle = `rgba(140,255,220,${0.34 * (1 - rise / 900)})`;
        ctx.lineWidth = clamp(center.scale * 2.2, 1, 5);
        ctx.beginPath();
        ctx.ellipse(center.x, center.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Spiral motes climbing the core.
      ctx.fillStyle = "rgba(190,255,235,0.8)";
      for (let i = 0; i < 14; i++) {
        const a = s.time * 1.7 + i * 2.4;
        const rise = ((s.time * 34 + i * 67) % 780);
        const p = cam.project(t.x + Math.cos(a) * t.radius * 0.4,
          ground + 40 + rise, t.z + Math.sin(a) * t.radius * 0.4);
        if (p && p.f < 3000) ctx.fillRect(p.x, p.y, clamp(p.scale * 2, 1, 4), clamp(p.scale * 2, 1, 4));
      }
    }
  }

  trees(s, cam) {
    const { ctx } = this;
    const visible = [];
    for (const tree of this.forest) {
      const dx = tree.x - s.x, dz = tree.z - s.z;
      const dist2 = dx * dx + dz * dz;
      if (dist2 > 1900 * 1900) continue;
      const p = cam.project(tree.x, tree.h, tree.z);
      if (p && p.f > 30) visible.push({ tree, p });
    }
    visible.sort((a, b) => b.p.f - a.p.f);
    for (const { tree, p } of visible.slice(0, 420)) {
      const hgt = tree.size * p.scale;
      if (hgt < 2) continue;
      const wid = hgt * 0.34;
      ctx.fillStyle = p.f > 1100 ? "#1d4a4c" : "#0c3338";
      for (let tier = 0; tier < 3; tier++) {
        const ty = p.y - hgt * (0.32 + tier * 0.3);
        const tw = wid * (1 - tier * 0.26);
        ctx.beginPath();
        ctx.moveTo(p.x + tree.lean * hgt, ty - hgt * 0.34);
        ctx.lineTo(p.x - tw, ty);
        ctx.lineTo(p.x + tw, ty);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = "rgba(230,244,255,0.75)";
      ctx.beginPath();
      ctx.moveTo(p.x + tree.lean * hgt, p.y - hgt * 1.26);
      ctx.lineTo(p.x - wid * 0.2, p.y - hgt * 1.02);
      ctx.lineTo(p.x + wid * 0.2, p.y - hgt * 1.02);
      ctx.closePath(); ctx.fill();
    }
  }

  beacons(s, cam) {
    const { ctx } = this;
    BEACONS.forEach((b, i) => {
      const ground = terrainHeight(b.x, b.z);
      const base = cam.project(b.x, ground, b.z);
      const top = cam.project(b.x, b.alt + 190, b.z);
      const done = s.photos[i];
      if (base && top && base.f < 5200) {
        const grad = ctx.createLinearGradient(base.x, base.y, top.x, top.y);
        grad.addColorStop(0, done ? "rgba(160,180,200,0.10)" : b.hue + "55");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.strokeStyle = grad;
        ctx.lineWidth = clamp(base.scale * 7, 2, 16);
        ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
      }
      const marker = cam.project(b.x, b.alt, b.z);
      if (!marker || marker.f > 5200) return;
      const r = clamp(marker.scale * 15, 5, 30) * (1 + 0.1 * Math.sin(s.time * 4 + i));
      ctx.save();
      ctx.translate(marker.x, marker.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = done ? "rgba(150,170,190,0.55)" : b.hue;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.fillRect(-r / 1.6, -r / 1.6, r * 1.25, r * 1.25);
      ctx.strokeRect(-r / 1.6, -r / 1.6, r * 1.25, r * 1.25);
      ctx.restore();
      if (!done && i === s.objectiveIndex && marker.f < 3200) {
        ctx.font = `600 ${clamp(marker.scale * 13, 11, 19)}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(4,16,34,0.62)";
        const label = `${b.name} · ${Math.round(marker.f)} m`;
        const tw = ctx.measureText(label).width + 16;
        ctx.fillRect(marker.x - tw / 2, marker.y - r - 30, tw, 22);
        ctx.fillStyle = "#eaf6ff";
        ctx.fillText(label, marker.x, marker.y - r - 14);
      }
    });
  }

  glider(s, w, h) {
    const { ctx } = this;
    const cx = w / 2;
    const cy = h * 0.615 + Math.sin(s.time * 2.1) * 3 - s.pitchVis * 16;
    const span = w * 0.74;
    const bankPx = s.bank * h * 0.085;
    ctx.save();
    ctx.translate(cx, cy);
    // Wing shadow-glow on the snow far below is skipped; draw the ship.
    const wing = (side) => {
      ctx.beginPath();
      ctx.moveTo(side * 26, 6);
      ctx.lineTo(side * span / 2, -bankPx * side - 16);
      ctx.lineTo(side * span / 2, -bankPx * side - 2);
      ctx.lineTo(side * 30, 30);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, -20, 0, 34);
      g.addColorStop(0, "#f4f9ff");
      g.addColorStop(0.55, "#b9d4ee");
      g.addColorStop(1, "#6f93bb");
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = "rgba(20,44,74,0.65)";
      ctx.lineWidth = 2;
      ctx.stroke();
      // Aurora cheatline + aileron hinge.
      ctx.strokeStyle = side < 0 ? "#ff5a6e" : "#38e6a0";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(side * 60, 12);
      ctx.lineTo(side * (span / 2 - 26), -bankPx * side - 8);
      ctx.stroke();
      ctx.strokeStyle = "rgba(20,44,74,0.4)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(side * span * 0.3, 8 - bankPx * side * 0.55);
      ctx.lineTo(side * span * 0.47, -bankPx * side - 2);
      ctx.stroke();
    };
    wing(-1); wing(1);
    // Wingtip lights + strobe.
    for (const side of [-1, 1]) {
      const lx = side * span / 2;
      const ly = -bankPx * side - 9;
      ctx.fillStyle = side < 0 ? "#ff4055" : "#2bff9a";
      ctx.beginPath(); ctx.arc(lx, ly, 6, 0, Math.PI * 2); ctx.fill();
      if (Math.sin(s.time * 6) > 0.86) {
        ctx.fillStyle = "rgba(255,255,255,0.95)";
        ctx.beginPath(); ctx.arc(lx, ly, 11, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Fuselage, tail and canopy with the pilot.
    ctx.fillStyle = "#e8f2fd";
    ctx.beginPath();
    ctx.moveTo(0, -64);
    ctx.bezierCurveTo(27, -34, 30, 26, 17, 84);
    ctx.lineTo(-17, 84);
    ctx.bezierCurveTo(-30, 26, -27, -34, 0, -64);
    ctx.fill();
    ctx.strokeStyle = "rgba(20,44,74,0.6)"; ctx.stroke();
    ctx.fillStyle = "#31597f";
    ctx.beginPath();
    ctx.moveTo(-72, 96); ctx.lineTo(72, 96); ctx.lineTo(52, 116); ctx.lineTo(-52, 116);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#f0b64a";
    ctx.beginPath();
    ctx.moveTo(-6, 62); ctx.lineTo(0, 30); ctx.lineTo(7, 62); ctx.lineTo(7, 104); ctx.lineTo(-6, 104);
    ctx.closePath(); ctx.fill();
    const canopy = ctx.createLinearGradient(-20, -58, 20, 6);
    canopy.addColorStop(0, "rgba(190,235,255,0.95)");
    canopy.addColorStop(0.5, "rgba(70,150,205,0.88)");
    canopy.addColorStop(1, "rgba(24,70,120,0.92)");
    ctx.fillStyle = canopy;
    ctx.beginPath();
    ctx.ellipse(0, -26, 19, 38, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffd9a8";
    ctx.beginPath(); ctx.arc(0, -30, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#e4572e";
    ctx.beginPath(); ctx.arc(0, -34, 10, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.beginPath(); ctx.ellipse(-7, -44, 5, 15, 0.35, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  cockpit(s, w, h) {
    const { ctx } = this;
    ctx.strokeStyle = "rgba(10,24,44,0.92)";
    ctx.lineWidth = Math.max(16, w * 0.022);
    ctx.beginPath();
    ctx.moveTo(w * 0.06, h);
    ctx.quadraticCurveTo(w * 0.1, h * 0.16, w * 0.5, h * 0.1);
    ctx.quadraticCurveTo(w * 0.9, h * 0.16, w * 0.94, h);
    ctx.stroke();
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(w / 2, h * 0.1); ctx.lineTo(w / 2, h * 0.3); ctx.stroke();
    // Gunsight-style photo reticle.
    ctx.strokeStyle = s.objective.inRange ? "#7dffce" : "rgba(190,230,255,0.75)";
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(w / 2, h * 0.44, 44, 0, Math.PI * 2); ctx.stroke();
    for (const [dx, dy] of [[0, -58], [0, 58], [-58, 0], [58, 0]]) {
      ctx.beginPath();
      ctx.moveTo(w / 2 + dx * 0.78, h * 0.44 + dy * 0.78);
      ctx.lineTo(w / 2 + dx, h * 0.44 + dy);
      ctx.stroke();
    }
  }

  panelBox(x, y, w, h, title, value, unit, accent = "#7dffce") {
    const { ctx } = this;
    ctx.fillStyle = "rgba(5,18,36,0.78)";
    ctx.strokeStyle = "rgba(140,200,255,0.4)";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
    ctx.textAlign = "left";
    ctx.fillStyle = "#9fc6e8";
    ctx.font = "700 13px system-ui, sans-serif";
    ctx.fillText(title, x + 14, y + 22);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 34px system-ui, sans-serif";
    ctx.fillText(value, x + 14, y + 60);
    const valueWidth = ctx.measureText(value).width;
    ctx.fillStyle = accent;
    ctx.font = "700 14px system-ui, sans-serif";
    ctx.fillText(unit, x + 20 + valueWidth, y + 60);
  }

  gauge(cx, cy, r, label, frac, text, color) {
    const { ctx } = this;
    ctx.fillStyle = "rgba(7,22,42,0.92)";
    ctx.strokeStyle = "rgba(160,210,255,0.65)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.strokeStyle = i % 5 === 0 ? "#eaf6ff" : "rgba(190,220,250,0.55)";
      ctx.lineWidth = i % 5 === 0 ? 2.5 : 1.4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9));
      ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
      ctx.stroke();
    }
    const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * (r - 13), cy + Math.sin(a) * (r - 13));
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = "center";
    ctx.fillStyle = "#9fc6e8";
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.fillText(label, cx, cy + r * 0.44);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 15px system-ui, sans-serif";
    ctx.fillText(text, cx, cy + r * 0.76);
  }

  hud(s, w, h) {
    const { ctx } = this;
    const headingDeg = Math.round(((s.heading * 180 / Math.PI) % 360 + 360) % 360);
    this.panelBox(18, 16, 176, 76, "ALTITUDE", String(Math.round(s.alt)), "m");
    this.panelBox(206, 16, 176, 76, "AIRSPEED", String(Math.round(s.speedKmh)), "km/h",
      s.speedKmh < 68 ? "#ff7a7a" : "#7dffce");
    this.panelBox(394, 16, 150, 76, "HEADING", String(headingDeg).padStart(3, "0") + "°", "",
      "#8fd0ff");
    // Objective card.
    const ow = 330;
    ctx.fillStyle = "rgba(5,18,36,0.8)";
    ctx.strokeStyle = s.objective.inRange ? "#7dffce" : "rgba(140,200,255,0.45)";
    ctx.lineWidth = s.objective.inRange ? 3 : 1.5;
    ctx.beginPath(); ctx.roundRect(w - ow - 18, 16, ow, 104, 14); ctx.fill(); ctx.stroke();
    ctx.textAlign = "left";
    ctx.fillStyle = "#9fc6e8";
    ctx.font = "700 13px system-ui, sans-serif";
    ctx.fillText(s.objective.kicker, w - ow + 2, 42);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 25px system-ui, sans-serif";
    ctx.fillText(s.objective.label, w - ow + 2, 74);
    ctx.font = "600 16px system-ui, sans-serif";
    ctx.fillStyle = s.objective.inRange ? "#7dffce" : "#cfe6ff";
    ctx.fillText(s.objective.detail, w - ow + 2, 100);
    // Bearing arrow.
    const ax = w - 58, ay = 68;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(s.objective.bearingDiff);
    ctx.fillStyle = s.objective.inRange ? "#7dffce" : "#ffd678";
    ctx.beginPath();
    ctx.moveTo(0, -22); ctx.lineTo(13, 14); ctx.lineTo(0, 6); ctx.lineTo(-13, 14);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    // Photo pips + score + timer.
    for (let i = 0; i < BEACONS.length; i++) {
      ctx.save();
      ctx.translate(34 + i * 34, 126);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = s.photos[i] ? BEACONS[i].hue : "rgba(160,190,220,0.35)";
      ctx.fillRect(-9, -9, 18, 18);
      ctx.restore();
    }
    ctx.fillStyle = "rgba(5,18,36,0.72)";
    ctx.beginPath(); ctx.roundRect(12, 142, 196, 92, 12); ctx.fill();
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 21px system-ui, sans-serif";
    ctx.fillText(`SCORE ${s.score}`, 24, 172);
    const mins = Math.floor(Math.max(0, s.timerLeft) / 60);
    const secs = Math.floor(Math.max(0, s.timerLeft) % 60);
    ctx.fillStyle = s.timerLeft < 30 ? "#ff8a8a" : "#cfe6ff";
    ctx.font = "700 18px system-ui, sans-serif";
    ctx.fillText(`TIME ${mins}:${String(secs).padStart(2, "0")}`, 24, 198);
    ctx.fillStyle = "#9fc6e8";
    ctx.font = "600 15px system-ui, sans-serif";
    ctx.fillText(`WIND ${s.wind.speed.toFixed(1)} m/s · ${s.difficulty.label.split("· ")[1]}`, 24, 222);
    // Hull + energy bars, bottom left.
    this.bar(18, h - 58, 210, 15, s.hull / 100, "HULL", s.hull > 45 ? "#38e6a0" : "#ff7a7a");
    this.bar(18, h - 32, 210, 15, clamp(s.energy, 0, 1), "ENERGY", "#8fd0ff");
    // Instrument cluster, bottom centre.
    const py = h - 58;
    ctx.fillStyle = "rgba(5,16,32,0.82)";
    ctx.strokeStyle = "rgba(140,200,255,0.4)";
    ctx.beginPath(); ctx.roundRect(w / 2 - 252, h - 118, 504, 106, 18); ctx.fill(); ctx.stroke();
    this.gauge(w / 2 - 168, py, 46, "ALT m", s.alt / 1400, String(Math.round(s.alt)), "#7dffce");
    this.gauge(w / 2 - 56, py, 46, "SPD km/h", s.speedKmh / 200, String(Math.round(s.speedKmh)),
      s.speedKmh < 68 ? "#ff7a7a" : "#ffd678");
    this.gauge(w / 2 + 56, py, 46, "VARIO", (s.vario + 8) / 18,
      (s.vario >= 0 ? "+" : "") + s.vario.toFixed(1), s.vario > 0.4 ? "#38e6a0" : "#8fd0ff");
    this.gauge(w / 2 + 168, py, 46, "HDG", headingDeg / 360,
      String(headingDeg).padStart(3, "0") + "°", "#ffb3e2");
    // Compass strip.
    ctx.fillStyle = "rgba(5,18,36,0.72)";
    ctx.beginPath(); ctx.roundRect(w / 2 - 190, 104, 380, 34, 10); ctx.fill();
    ctx.textAlign = "center";
    ctx.font = "700 15px system-ui, sans-serif";
    for (let d = -60; d <= 60; d += 15) {
      const deg = ((headingDeg + d) % 360 + 360) % 360;
      const label = deg === 0 ? "N" : deg === 90 ? "E" : deg === 180 ? "S" : deg === 270 ? "W"
        : String(Math.round(deg / 10)).padStart(2, "0");
      ctx.fillStyle = d === 0 ? "#7dffce" : "#cfe6ff";
      ctx.fillText(label, w / 2 + d * 3, 127);
    }
    ctx.fillStyle = "#ffd678";
    ctx.beginPath();
    ctx.moveTo(w / 2 - 7, 138); ctx.lineTo(w / 2 + 7, 138); ctx.lineTo(w / 2, 148);
    ctx.closePath(); ctx.fill();
    // Centre messages and warnings.
    if (s.message) {
      ctx.textAlign = "center";
      ctx.font = "800 34px system-ui, sans-serif";
      ctx.fillStyle = "rgba(4,14,30,0.55)";
      const tw = ctx.measureText(s.message).width + 44;
      ctx.beginPath(); ctx.roundRect(w / 2 - tw / 2, h * 0.2, tw, 54, 14); ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(s.message, w / 2, h * 0.2 + 38);
      if (s.subMessage) {
        ctx.font = "600 18px system-ui, sans-serif";
        ctx.fillStyle = "#cfe6ff";
        ctx.fillText(s.subMessage, w / 2, h * 0.2 + 80);
      }
    }
    if (s.objective.inRange && s.mode === "flying") {
      ctx.textAlign = "center";
      ctx.font = "800 24px system-ui, sans-serif";
      ctx.fillStyle = Math.sin(s.time * 7) > -0.2 ? "#7dffce" : "#ffffff";
      ctx.fillText(s.objective.action, w / 2, h * 0.335);
    }
    if (s.stall && s.mode === "flying") {
      ctx.textAlign = "center";
      ctx.font = "900 30px system-ui, sans-serif";
      ctx.fillStyle = Math.sin(s.time * 10) > 0 ? "#ff5a5a" : "#ffd0d0";
      ctx.fillText("STALL — NOSE DOWN (S)", w / 2, h * 0.14);
    } else if (s.lift > 1.2 && s.mode === "flying") {
      ctx.textAlign = "center";
      ctx.font = "800 21px system-ui, sans-serif";
      ctx.fillStyle = "#7dffce";
      ctx.fillText(`THERMAL LIFT +${s.lift.toFixed(1)} m/s`, w / 2, h * 0.14);
    }
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(207,230,255,0.78)";
    ctx.font = "600 14px system-ui, sans-serif";
    ctx.fillText("A/D bank · W/S pitch · SPACE photo · B brake",
      w - 18, h - 18);
  }

  bar(x, y, w, h, frac, label, color) {
    const { ctx } = this;
    ctx.fillStyle = "rgba(5,18,36,0.78)";
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 7); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(x + 2, y + 2, (w - 4) * clamp(frac, 0, 1), h - 4, 5); ctx.fill();
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 11px system-ui, sans-serif";
    ctx.fillText(label, x + 9, y + h - 4);
  }

  centerCard(w, h, title, sub) {
    const { ctx } = this;
    ctx.fillStyle = "rgba(3,10,24,0.62)";
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 54px system-ui, sans-serif";
    ctx.fillText(title, w / 2, h * 0.46);
    ctx.font = "600 20px system-ui, sans-serif";
    ctx.fillStyle = "#cfe6ff";
    ctx.fillText(sub, w / 2, h * 0.46 + 44);
  }

  menu(s, w, h) {
    const { ctx } = this;
    const grad = ctx.createLinearGradient(0, 0, w * 0.72, 0);
    grad.addColorStop(0, "rgba(3,12,28,0.88)");
    grad.addColorStop(1, "rgba(3,12,28,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    const x = w * 0.055;
    ctx.textAlign = "left";
    ctx.fillStyle = "#7dffce";
    ctx.font = "800 19px system-ui, sans-serif";
    ctx.fillText("A  N I G H T   S U R V E Y   F L I G H T", x, h * 0.13);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 76px system-ui, sans-serif";
    ctx.fillText("AURORA", x, h * 0.13 + 74);
    ctx.fillText("THERMAL", x, h * 0.13 + 148);
    ctx.font = "600 20px system-ui, sans-serif";
    ctx.fillStyle = "#cfe6ff";
    const lines = [
      "Ride rising thermals under the aurora, photograph",
      "five survey beacons, then land on the lit ice runway.",
      "No engine: altitude is money, speed is change.",
    ];
    lines.forEach((line, i) => ctx.fillText(line, x, h * 0.13 + 192 + i * 29));
    ctx.font = "600 16px system-ui, sans-serif";
    ctx.fillStyle = "#9fc6e8";
    ctx.fillText("A/D or mouse — bank    W/S — pitch    SPACE / click — photo", x, h * 0.545);
    ctx.fillText("B — air brake    C — cockpit    P — pause    M — mute", x, h * 0.545 + 24);
    for (const region of menuRegions(w, h)) {
      const isStart = region.id === "start";
      const diffIndex = isStart ? -1 : Number(region.id.slice(4));
      const selected = diffIndex === s.difficultyIndex;
      ctx.fillStyle = isStart ? "#1fae74" : selected ? "rgba(64,180,140,0.85)" : "rgba(16,42,72,0.85)";
      ctx.strokeStyle = selected || isStart ? "#7dffce" : "rgba(140,200,255,0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(region.x, region.y, region.w, region.h, 12);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = isStart ? "900 24px system-ui, sans-serif" : "700 19px system-ui, sans-serif";
      const label = isStart ? "▶  TAKE OFF" : s.difficulties[diffIndex].label
        + `  ·  ×${s.difficulties[diffIndex].mult} score`;
      ctx.fillText(label, region.x + 20, region.y + region.h / 2 + 8);
    }
    ctx.font = "600 15px system-ui, sans-serif";
    ctx.fillStyle = "rgba(207,230,255,0.85)";
    ctx.fillText("Enter also takes off · best score is kept on this device", x, h - 26);
    if (s.bestScore > 0) {
      ctx.textAlign = "right";
      ctx.fillText(`BEST ${s.bestScore}`, w - 24, 36);
    }
  }

  endScreen(s, w, h) {
    const { ctx } = this;
    ctx.fillStyle = "rgba(3,10,24,0.58)";
    ctx.fillRect(0, 0, w, h);
    const r = s.result;
    const pw = Math.min(620, w * 0.62);
    const px = w / 2 - pw / 2;
    const py = h * 0.1;
    ctx.fillStyle = "rgba(6,20,40,0.94)";
    ctx.strokeStyle = "rgba(125,255,206,0.65)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(px, py, pw, h * 0.62, 22); ctx.fill(); ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#9fc6e8";
    ctx.font = "800 17px system-ui, sans-serif";
    ctx.fillText(r.kicker, w / 2, py + 44);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 46px system-ui, sans-serif";
    ctx.fillText(r.title, w / 2, py + 96);
    ctx.fillStyle = r.ratingColor;
    ctx.font = "900 92px system-ui, sans-serif";
    ctx.fillText(r.rating, w / 2 - 150, py + 196);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 44px system-ui, sans-serif";
    ctx.fillText(String(r.score), w / 2 + 90, py + 182);
    ctx.font = "700 16px system-ui, sans-serif";
    ctx.fillStyle = "#9fc6e8";
    ctx.fillText("POINTS", w / 2 + 90, py + 208);
    ctx.textAlign = "left";
    ctx.font = "600 19px system-ui, sans-serif";
    r.lines.forEach((line, i) => {
      ctx.fillStyle = "#cfe6ff";
      ctx.fillText(line[0], px + 56, py + 258 + i * 34);
      ctx.textAlign = "right";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(line[1], px + pw - 56, py + 258 + i * 34);
      ctx.textAlign = "left";
    });
    for (const region of endRegions(w, h)) {
      ctx.fillStyle = "#1fae74";
      ctx.strokeStyle = "#7dffce";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(region.x, region.y, region.w, region.h, 13);
      ctx.fill(); ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 23px system-ui, sans-serif";
      ctx.fillText("↻  FLY AGAIN (R)", w / 2, region.y + 35);
    }
  }
}
