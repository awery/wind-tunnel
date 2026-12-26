// Exports the vehicles of the neighbouring projects to public/models/*.glb.
//
//   npm run models                        all of them
//   npm run models -- tgv tank            only these
//   npm run models -- --list steam        what the model is made of, without exporting it
//
// Needs engine-workbench, baja-racer, block-breaker and fire-fighter next to this folder (or
// in the folder named by REPOS). Of them, only what they have committed is read, through a copy,
// and nothing is written to them; engine-workbench has to be installed (npm install), as two of
// its packages are used where they are. The results are part of this project, so this is run
// only when a vehicle has changed.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPOS = path.resolve(process.env.REPOS ?? path.join(HERE, '..'));
const SOURCES = { steam: 'engine-workbench', tgv: 'engine-workbench', truck: 'baja-racer', tank: 'block-breaker', canadair: 'fire-fighter', helicopter: 'fire-fighter' };

const args = process.argv.slice(2);
const list = args.includes('--list');
const shots = args.find((a) => a.startsWith('--shots='))?.slice(8);
const names = args.filter((a) => !a.startsWith('--'));
const unknown = names.filter((n) => !(n in SOURCES));
if (unknown.length) {
  console.error(`No model called ${unknown.join(', ')}. There are: ${Object.keys(SOURCES).join(', ')}.`);
  process.exit(1);
}
const wanted = names.length ? names : Object.keys(SOURCES);

const copy = mkdtempSync(path.join(tmpdir(), 'wind-tunnel-models-'));
let server;
let browser;
try {
  for (const repo of new Set(wanted.map((n) => SOURCES[n]))) {
    const from = path.join(REPOS, repo);
    if (!existsSync(from)) throw new Error(`${repo} is not in ${REPOS}`);
    mkdirSync(path.join(copy, repo));
    const tar = execFileSync('git', ['-C', from, 'archive', 'HEAD'], { maxBuffer: 1 << 30 });
    execFileSync('tar', ['-x', '-C', path.join(copy, repo)], { input: tar });
  }
  const three = path.join(HERE, 'node_modules/three');
  const other = (name) => path.join(REPOS, 'engine-workbench/node_modules', name);
  server = await createServer({
    root: HERE,
    logLevel: 'error',
    cacheDir: path.join(copy, 'cache'),
    server: { port: 5297, fs: { allow: [HERE, copy, path.join(REPOS, 'engine-workbench/node_modules')] } },
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: {
      // everything has to use one and the same Three.js
      alias: [
        { find: /^three$/, replacement: path.join(three, 'build/three.module.js') },
        { find: /^three\/(addons|examples\/jsm)\//, replacement: path.join(three, 'examples/jsm') + '/' },
        { find: /^three-bvh-csg$/, replacement: path.join(other('three-bvh-csg'), 'src/index.js') },
        { find: /^three-mesh-bvh$/, replacement: path.join(other('three-mesh-bvh'), 'src/index.js') },
      ],
    },
  });
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true, args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page:', e.message));
  await page.goto(`${server.resolvedUrls.local[0]}tools/models/index.html`);
  await page.waitForFunction(() => window.bake, null, { timeout: 30_000 });
  mkdirSync(path.join(HERE, 'public/models'), { recursive: true });
  for (const name of wanted) {
    const t = Date.now();
    const r = await page.evaluate(({ name, base, list }) => window.bake(name, base, list), { name, base: `/@fs${copy}`, list });
    if (list) {
      console.log(r.report);
      continue;
    }
    const data = Buffer.from(r.data, 'base64');
    writeFileSync(path.join(HERE, `public/models/${name}.glb`), data);
    if (shots) writeFileSync(path.join(shots, `${name}.png`), Buffer.from(r.picture.split(',')[1], 'base64'));
    console.log(`${name}: ${r.before} triangles, ${r.after} kept; ${(data.length / 1024).toFixed(0)} kB, ${(gzipSync(data).length / 1024).toFixed(0)} kB compressed; ${((Date.now() - t) / 1000).toFixed(1)} s\n  ${r.report}`);
  }
} finally {
  await browser?.close();
  await server?.close();
  rmSync(copy, { recursive: true, force: true });
}
