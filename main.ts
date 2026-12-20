// SKYLANTERN AIRMAIL — Archipelago Flight
// make.fun entry builder for bounty best-flight-game-20261220-1200.
//
// Copies game/ and screenshots/ into the output directory (MAKEFUN_OUTPUT_DIR,
// default /output) and writes dossier.json there using the vendored make.fun
// library, so the dossier the scorer rebuilds matches byte for byte.
// Node 22 standard library only; no install, no build step.
//
// Revision notes: validates the entry before copying — the game shell must
// exist, exactly the four judged screenshots must be present and each must
// fit the 256 KiB cap — so a broken tree fails here with a readable message
// instead of at submission time.
import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const SCREENSHOT_MAX = 4;
const SCREENSHOT_MAX_BYTES = 262144;
const TEXT_MAX_BYTES = 163840;

function fail(message: string): never {
  throw new Error(`skylantern-airmail: ${message}`);
}

// --- validate the entry tree ---------------------------------------------------
const gameDir = join(here, 'game');
const shotsDir = join(here, 'screenshots');
if (!existsSync(join(gameDir, 'index.html'))) fail('game/index.html is missing');
if (!existsSync(join(gameDir, 'src', 'main.js'))) fail('game/src/main.js is missing');
if (!existsSync(shotsDir)) fail('screenshots/ is missing');

const screenshots = readdirSync(shotsDir)
  .filter((name) => /\.(jpe?g|png)$/i.test(name))
  .sort();
if (screenshots.length !== SCREENSHOT_MAX) {
  fail(`expected ${SCREENSHOT_MAX} screenshots, found ${screenshots.length}: ${screenshots.join(', ')}`);
}
for (const name of screenshots) {
  const { size } = statSync(join(shotsDir, name));
  if (size > SCREENSHOT_MAX_BYTES) {
    fail(`screenshots/${name} is ${size} bytes, over the ${SCREENSHOT_MAX_BYTES} cap`);
  }
}

// --- copy into the output directory ---------------------------------------------
mkdirSync(out, { recursive: true });
for (const part of ['game', 'screenshots']) {
  cpSync(join(here, part), join(out, part), { recursive: true });
}

// --- write the dossier the scorer will rebuild -----------------------------------
const dossier = buildDossier(out, {
  text_max_bytes: TEXT_MAX_BYTES,
  screenshots: { max: SCREENSHOT_MAX, max_bytes: SCREENSHOT_MAX_BYTES },
});
writeFileSync(join(out, 'dossier.json'), dossier);
console.log(
  `skylantern-airmail: ${screenshots.length} screenshots, ` +
  `dossier.json ${dossier.length} bytes -> ${join(out, 'dossier.json')}`,
);
