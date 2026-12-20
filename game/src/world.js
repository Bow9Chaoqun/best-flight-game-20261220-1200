// Aurora Thermal — world definition: valley, beacons, thermals, ice runway.
// Coordinates are metres. North is -z, east is +x, altitude is metres MSL.

export const RUNWAY = {
  x: 0, z: -3650, length: 760, width: 64, headingDeg: 0, elevation: 128,
};

export const BEACONS = [
  { name: "Vela Light", x: -420, z: -950, alt: 760, hue: "#7dffce" },
  { name: "Kite Spire", x: 520, z: -1550, alt: 840, hue: "#8fd0ff" },
  { name: "Moth Chapel", x: -640, z: -2150, alt: 700, hue: "#ffb3e2" },
  { name: "Sable Cairn", x: 560, z: -2750, alt: 855, hue: "#ffe28a" },
  { name: "North Lantern", x: -260, z: -3250, alt: 640, hue: "#b6ff8f" },
];

export const THERMALS = [
  { x: -180, z: -700, radius: 210, strength: 7.5 },
  { x: 300, z: -1350, radius: 230, strength: 8.5 },
  { x: -380, z: -1950, radius: 220, strength: 8.0 },
  { x: 320, z: -2550, radius: 240, strength: 9.0 },
  { x: -60, z: -3050, radius: 200, strength: 7.0 },
  { x: 700, z: -900, radius: 190, strength: 6.5 },
  { x: -850, z: -2800, radius: 200, strength: 7.0 },
];

export const START = { x: 0, z: 250, alt: 860, headingDeg: 0, speedKmh: 132 };

function ridge(x, z) {
  const side = Math.max(0, Math.abs(x) - 980) / 1500;
  const peaks = 0.55 + 0.45 * Math.sin(z * 0.0016 + Math.sign(x) * 1.7)
    + 0.25 * Math.sin(z * 0.0041 - x * 0.0007);
  return Math.min(540, side * side * 430 * Math.max(0.25, peaks));
}

export function terrainHeight(x, z) {
  let h = 118
    + 26 * Math.sin(x * 0.0011 + 2.0) * Math.cos(z * 0.0009)
    + 14 * Math.sin((x + z) * 0.0023)
    + ridge(x, z);
  // Flatten the frozen lake basin west of the route.
  const lake = Math.exp(-(((x + 980) / 520) ** 2 + ((z + 1750) / 900) ** 2));
  h = h * (1 - lake * 0.82) + 104 * lake * 0.82;
  // Flatten the runway shelf so the strip sits on level ice.
  const dx = Math.max(0, Math.abs(x - RUNWAY.x) - RUNWAY.width * 1.6);
  const dz = Math.max(0, Math.abs(z - RUNWAY.z) - RUNWAY.length * 0.62);
  const shelf = Math.exp(-((dx / 260) ** 2 + (dz / 260) ** 2));
  h = h * (1 - shelf) + RUNWAY.elevation * shelf;
  // Gentle bowl at the launch meadow.
  const home = Math.exp(-(((x) / 420) ** 2 + ((z - 350) / 420) ** 2));
  h = h * (1 - home * 0.7) + 122 * home * 0.7;
  return h;
}

export function onRunway(x, z, margin = 0) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + margin
    && Math.abs(z - RUNWAY.z) <= RUNWAY.length / 2 + margin;
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildForest(count = 900) {
  const rand = mulberry(20261220);
  const trees = [];
  while (trees.length < count) {
    const x = (rand() - 0.5) * 5200;
    const z = 700 - rand() * 5600;
    const h = terrainHeight(x, z);
    if (h > 520 || onRunway(x, z, 90)) continue;
    if (Math.abs(x) < 90 && z < 500 && z > -3900) continue; // keep the valley lane open
    trees.push({ x, z, h, size: 13 + rand() * 17, lean: (rand() - 0.5) * 0.14 });
  }
  return trees;
}

export function buildStars(count = 340) {
  const rand = mulberry(77123);
  return Array.from({ length: count }, () => ({
    x: rand(), y: rand() * 0.62, r: 0.6 + rand() * 1.7, tw: rand() * Math.PI * 2,
  }));
}

export function thermalLiftAt(x, z, alt) {
  let lift = 0;
  let nearest = null;
  for (const t of THERMALS) {
    const d = Math.hypot(x - t.x, z - t.z);
    if (d < t.radius * 1.25) {
      const core = Math.max(0, 1 - (d / t.radius) ** 2);
      const ceiling = Math.max(0, 1 - Math.max(0, alt - 1250) / 500);
      const here = t.strength * core * ceiling;
      if (here > lift) { lift = here; nearest = t; }
    }
  }
  return { lift, thermal: nearest };
}

export const DIFFICULTIES = [
  { id: "calm", label: "1 · Calm Night", wind: 2.2, gust: 0.8, seconds: 270, mult: 1 },
  { id: "breezy", label: "2 · Breezy", wind: 5.0, gust: 2.4, seconds: 240, mult: 1.25 },
  { id: "storm", label: "3 · Aurora Storm", wind: 8.5, gust: 4.6, seconds: 215, mult: 1.5 },
];
