// Runs the tunnels on cases with known answers and prints a table: npm run validate [-- wing ball]
// The words pick the cases whose name holds one of them. All of them take a few minutes.
import { open } from './chrome.mjs';

const kmh = (v) => v / 3.6;
/** Straight on the grid, at a given Reynolds number, without the app's corrections. */
const post = (reynolds, drag, beat) => ({ name: `Round post, Reynolds number ${reynolds}`, code: `api.post(${reynolds})`, drag: (r) => r.cd, beat: beat && ((r) => r.strouhal), known: { drag, beat } });
/** A shape of the catalogue, as the app runs it. The published figures come from the catalogue too. */
const shape = (name, id, set = {}, what = 'drag') => ({
  name,
  code: `api.drive('${id}', ${JSON.stringify(set)}, 240000, {}, 0, true, false, 90)`,
  [what]: (r) => r[what],
});

const cases = [
  post(20, [2.0, 2.1]),
  post(40, [1.5, 1.6]),
  post(100, [1.3, 1.4], [0.16, 0.17]),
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
  shape('Car', 'car'),
  shape('Cyclist, drag area in m²', 'cyclist'),
  shape('Wing with tips, 10°', 'wing3', {}, 'lift'),
];

const words = process.argv.slice(2).map((w) => w.toLowerCase());
const chosen = cases.filter((c) => !words.length || words.some((w) => c.name.toLowerCase().includes(w)));
const { page, problems, close } = await open('tools/validate/', { port: 5297 });
const range = (k) => (k ? `${+k[0].toFixed(2)} to ${+k[1].toFixed(2)}` : '');
const names = { drag: 'drag', lift: 'lift', beat: 'swirls (Strouhal number)' };
try {
  await page.waitForFunction(() => window.api);
  console.log('| Case | What | Here | Published | Off by |\n|---|---|---|---|---|');
  for (const c of chosen) {
    const r = await page.evaluate(c.code);
    const known = c.known ?? { drag: r.known?.[0], lift: r.known?.[1] };
    for (const what of ['drag', 'lift', 'beat']) {
      if (!c[what]) continue;
      // a cyclist's drag is given as an area
      const v = c[what](r) * (c.name.includes('drag area') ? r.frontal : 1);
      const k = known[what];
      // how far outside the published range
      const by = !k ? 0 : v > k[1] ? v / k[1] - 1 : v < k[0] ? v / k[0] - 1 : 0;
      const off = !k ? '' : Math.abs(by) < 0.005 ? 'within' : `${by > 0 ? '+' : '−'}${Math.round(Math.abs(by) * 100)}%`;
      console.log(`| ${c.name} | ${names[what]} | ${v.toFixed(what === 'beat' ? 3 : 2)} | ${range(k)} | ${off} |`);
    }
    if (r.settled !== undefined && r.settled < 1) console.log(`  (stopped before it had settled: ${Math.round(r.settled * 100)}%)`);
  }
  const bad = problems.filter((p) => p.startsWith('exception'));
  if (bad.length) console.log(bad.join('\n'));
} finally {
  await close();
}
