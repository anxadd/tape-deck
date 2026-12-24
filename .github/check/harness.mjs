// Shared helpers for the browser check. Serves the repo folder, opens Chromium,
// and prints screenshots into the job log (base64 JPEG) so they can be read back.
import { chromium } from '/tmp/pw/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';

export const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
export const LAPTOP = { width: 1440, height: 900, deviceScaleFactor: 1 };
export const PHONE_LANDSCAPE = { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

let failures = 0;
export function check(ok, what) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures++;
}

export async function serve(dir = '.', port = 8000) {
  const p = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' });
  await wait(1200);
  return { url: `http://127.0.0.1:${port}/`, stop: () => p.kill() };
}

export async function browser() {
  return chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
}

// Opens a page with a viewport and collects console errors and page errors.
export async function open(b, url, viewport, name) {
  const { width, height, ...rest } = viewport;
  const ctx = await b.newContext({ viewport: { width, height }, ...rest });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => { page.errors.push(String(e)); console.log(`PAGEERROR [${name}] ${e}`); });
  page.on('console', m => { if (m.type() === 'error') { page.errors.push(m.text()); console.log(`CONSOLEERROR [${name}] ${m.text()}`); } });
  await page.goto(url, { waitUntil: 'load' });
  return page;
}

export async function shot(page, name, opts = {}) {
  const buf = await page.screenshot({ type: 'jpeg', quality: 62, ...opts });
  const b64 = buf.toString('base64');
  const CH = 6000;
  const n = Math.ceil(b64.length / CH);
  for (let i = 0; i < n; i++) console.log(`SHOT ${name} ${i} ${n} ${b64.slice(i * CH, (i + 1) * CH)}`);
}

export function done() {
  console.log(`RESULT ${failures} failure(s)`);
  process.exit(failures ? 1 : 0);
}
