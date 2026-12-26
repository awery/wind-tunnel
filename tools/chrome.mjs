// Starts the dev server and a Chrome with the real graphics card, for the tools in this folder.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

export async function open(path, { width = 1400, height = 860, scale = 1, touch = false, port = 5299 } = {}) {
  // a page that is measuring must not start again because a file was saved
  const server = await createServer({ server: { port, strictPort: false, hmr: false, watch: null }, logLevel: 'error' });
  await server.listen();
  const base = server.resolvedUrls.local[0];
  const gpu = process.env.GL === 'software' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'];
  const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true, args: [...gpu, '--mute-audio'] });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`exception: ${e.stack ?? e.message}`));
  await page.goto(base + path);
  return {
    page,
    problems,
    async close() {
      await browser.close();
      await server.close();
    },
  };
}
