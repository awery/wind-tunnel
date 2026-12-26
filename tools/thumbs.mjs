// Takes the pictures on the cards of the solid shapes: npm run thumbs [-- car tgv]
import { mkdirSync, writeFileSync } from 'node:fs';
import { open } from './chrome.mjs';

const out = new URL('../public/thumbs/', import.meta.url);
mkdirSync(out, { recursive: true });
const { page, problems, close } = await open('tools/thumbs/', { port: 5296 });
try {
  await page.waitForFunction(() => window.picture);
  const ids = process.argv.slice(2);
  for (const id of ids.length ? ids : await page.evaluate(() => window.ids)) {
    const url = await page.evaluate((i) => window.picture(i), id);
    const bytes = Buffer.from(url.split(',')[1], 'base64');
    writeFileSync(new URL(`${id}.webp`, out), bytes);
    console.log(id, `${(bytes.length / 1024).toFixed(1)} kB`);
  }
  const bad = problems.filter((p) => p.startsWith('exception'));
  if (bad.length) console.log(bad.join('\n'));
} finally {
  await close();
}
