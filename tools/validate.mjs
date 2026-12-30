// Runs the tunnels on cases with known answers and prints a table: npm run validate [-- wing ball]
// The words pick the cases whose name holds one of them. All of them take some six minutes.
import { open } from './chrome.mjs';

const kmh = (v) => v / 3.6;
/** Straight on the grid, at a given Reynolds number, without the app's corrections. */
const post = (reynolds, drag, beat) => ({ name: `Round post, Reynolds number ${reynolds}`, code: `api.post(${reynolds})`, what: beat ? ['drag', 'beat'] : ['drag'], known: { drag, beat } });
/** A shape of the catalogue, as the app runs it. The published figures come from the catalogue too. */
const shape = (name, id, set = {}, ...what) => ({ name, code: `api.drive('${id}', ${JSON.stringify(set)})`, what: what.length ? what : ['drag'] });
/** 5% either way */
const about = (v) => [v * 0.95, v * 1.05];

const cases = [
  // the method itself, against what is known exactly
  {
    name: 'Air over a floor that stops',
    code: `Object.fromEntries(api.floor().map((v, i) => ['speed ' + 'abcd'[i], v]))`,
    what: ['speed a', 'speed b', 'speed c', 'speed d'],
    known: { 'speed a': about(0.276), 'speed b': about(0.52), 'speed c': about(0.843), 'speed d': about(0.966) },
  },
  { name: 'Round post, flat against a slice of space', code: `(() => { const r = api.slice(100); return { drag: r.solid, known: { drag: [r.flat * 0.95, r.flat * 1.05] } }; })()`, what: ['drag'] },
  post(20, [2.0, 2.1]),
  post(40, [1.5, 1.6]),
  post(100, [1.3, 1.4], [0.16, 0.17]),
  // the shapes, as the app shows them
  shape('Round post, 50 km/h', 'post'),
  shape('Round post, 230 km/h', 'post', { speed: kmh(230) }),
  shape('Streamlined post, 50 km/h', 'fairing'),
  shape('Square bar', 'square'),
  shape('Flat plate', 'plate'),
  ...[0, 4, 8, 12, 16].map((angle) => shape(`Wing (NACA 4412), ${angle}°`, 'wing', { angle }, 'lift')),
  shape('Even wing (NACA 0012), 8°', 'even-wing', { angle: 8 }, 'lift'),
  shape('Ball, 36 km/h', 'ball'),
  shape('Ball, 130 km/h', 'ball', { speed: kmh(130) }),
  shape('Crate', 'cube'),
  shape('VW Golf 8', 'golf'),
  shape('Volvo EX30', 'ex30'),
  shape('VW Multivan T7', 'multivan'),
  shape('Porsche 917 K', 'porsche917', {}, 'drag', 'lift'),
  shape('Cyclist, drag area in m²', 'cyclist'),
  // by lifting-line theory 1 / (π × aspect ratio × 0.95 to 1)
  { ...shape('Wing with tips, 10°', 'wing3', {}, 'lift', 'spread'), known: { spread: [1 / (3 * Math.PI), 1 / (2.85 * Math.PI)] } },
  // it must not matter how it happens to lie between the cells
  { name: 'Wing with tips, 10°, moved between the cells', code: `api.moved('wing3')`, what: ['apart'], known: { apart: [0, 0.1] } },
  shape('Wing with winglets, 10°', 'winglet', {}, 'lift', 'spread'),
  // nothing published to hold these against, but there are limits: a spin must neither blow the grid up nor push forwards
  ...[0.5, 1, 3].map((spin) => ({ ...shape(`Spinning post, 230 km/h, ${spin}×`, 'post', { speed: kmh(230), spin }, 'drag', 'lift'), known: { drag: [0, 2], lift: [0, 4 * Math.PI] } })),
  // so slow a spin has to leave the drag as it is without any
  { ...shape('Spinning ball, 130 km/h, 0.05×', 'ball', { speed: kmh(130), spin: 0.05 }, 'drag', 'lift'), known: { drag: about(0.25), lift: [0, 0.1] } },
  { ...shape('Spinning ball, 130 km/h, 1×', 'ball', { speed: kmh(130), spin: 1 }, 'drag', 'lift'), known: { drag: [0.3, 1], lift: [0.1, 1] } },
];

const words = process.argv.slice(2).map((w) => w.toLowerCase());
const chosen = cases.filter((c) => !words.length || words.some((w) => c.name.toLowerCase().includes(w)));
const { page, problems, close } = await open('tools/validate/', { port: 5297 });
const range = (k, digits = 2) => (k ? `${+k[0].toFixed(digits)} to ${+k[1].toFixed(digits)}` : '');
const names = { beat: 'swirls (Strouhal number)', spread: 'swirl drag for the lift', apart: 'change in lift' };
try {
  await page.waitForFunction(() => window.api);
  console.log('| Case | What | Here | Published | Off by |\n|---|---|---|---|---|');
  for (const c of chosen) {
    const r = await page.evaluate(c.code);
    for (const what of c.what) {
      // a cyclist's drag is given as an area
      const v = r[what] * (c.name.includes('drag area') ? r.area : 1);
      const k = { ...r.known, ...c.known }[what];
      // how far outside the published range
      const by = !k ? 0 : v > k[1] ? v / k[1] - 1 : v < k[0] ? v / k[0] - 1 : 0;
      const off = !k ? '' : Math.abs(by) < 0.005 ? 'within' : `${by > 0 ? '+' : '−'}${Math.round(Math.abs(by) * 100)}%`;
      console.log(`| ${c.name} | ${names[what] ?? what} | ${v.toFixed(what === 'beat' || what === 'spread' ? 3 : 2)} | ${range(k, what === 'spread' ? 3 : 2)} | ${off} |`);
    }
    if (r.settled < 1) console.log(`  (stopped before it had settled: ${Math.round(r.settled * 100)}%)`);
  }
  const bad = problems.filter((p) => p.startsWith('exception'));
  if (bad.length) console.log(bad.join('\n'));
} finally {
  await close();
}
