// Aurora Thermal entrypoint: hand the static game, its screenshots and the
// dossier to the grader. Runs twice and must write identical bytes both
// times, so every walk is sorted and nothing time-based is emitted.

import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync }
  from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const root = dirname(fileURLToPath(import.meta.url));
const output = process.env.MAKEFUN_OUTPUT_DIR
  ? resolve(process.env.MAKEFUN_OUTPUT_DIR)
  : "/output";

function listFiles(dir: string, base = dir): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...listFiles(full, base));
    else if (entry.isFile()) found.push(relative(base, full));
  }
  return found.sort();
}

function copyTree(from: string, to: string): number {
  let count = 0;
  for (const rel of listFiles(from)) {
    const dest = join(to, rel);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(join(from, rel), dest);
    count++;
  }
  return count;
}

for (const name of ["game", "screenshots", "dossier.json"]) {
  const target = join(output, name);
  if (existsSync(target)) rmSync(target, { recursive: true, force: true });
}
mkdirSync(output, { recursive: true });

const gameFiles = copyTree(join(root, "game"), join(output, "game"));
const shotFiles = copyTree(join(root, "screenshots"), join(output, "screenshots"));

const dossier = buildDossier(root, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
});
writeFileSync(join(output, "dossier.json"), dossier);

const total = statSync(join(output, "dossier.json")).size;
console.log(`aurora-thermal: ${gameFiles} game files, ${shotFiles} screenshots, dossier ${total} bytes`);
