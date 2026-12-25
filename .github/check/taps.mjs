// Tap sweep for Tape Deck: on a phone (and phone sideways), every key, switch and drawer
// control is tapped once with real touch, and nothing else than what it is for may happen.
import { shot, check, PHONE, PHONE_LANDSCAPE } from './harness.mjs';
import { tapSweep, keyboardCheck, freshReset } from './tapsweep.mjs';
import { setTimeout as wait } from 'node:timers/promises';

const KP = 1.255, KEYS = ['rec', 'rew', 'play', 'ff', 'stop', 'pause', 'eject'];
const UTIL = { shuffle: [-.96, .45], repeat: [0, .45], eco: [.96, .45], night: [-.96, -.32], sleep: [0, -.32], setup: [.96, -.32] };
const ready = async (p) => { await p.waitForFunction(() => window.deck && !document.getElementById('msg'), null, { timeout: 90000 }); await wait(500); };
// the 3D keys and switches, as spots on the screen
const points = (p) => p.evaluate(({ KEYS, KP, UTIL }) => {
  const at = (s, x, y, label) => { const [a, b] = deck.where(s, x, y, .1); return { label, x: a, y: b }; };
  return [at('head', 3.0, 9.98, 'power'), ...KEYS.map((k, i) => at('keys', (i - 3) * KP, -3.02, k)), ...Object.entries(UTIL).map(([k, [x, y]]) => at('util', x, y - .07, k))]
    .filter((q) => q.x > 0 && q.y > 0 && q.x < innerWidth && q.y < innerHeight);
}, { KEYS, KP, UTIL });

export default async function taps(b, url, { CLOCK } = {}) {
  for (const [vp, tag] of [[{ ...PHONE, deviceScaleFactor: 1 }, 'taps phone'], [{ ...PHONE_LANDSCAPE, deviceScaleFactor: 1 }, 'taps sideways']]) {
    const { width, height, ...rest } = vp;
    const ctx = await b.newContext({ viewport: { width, height }, ...rest });
    if (CLOCK) await ctx.addInitScript(CLOCK);
    const p = await ctx.newPage(); p.errors = [];
    p.on('pageerror', (e) => { p.errors.push(String(e)); console.log(`PAGEERROR [${tag}] ${e}`); });
    await p.goto(url);
    const off = await freshReset(p, url, ready, { dbs: ['tape-deck'] });
    const on = async (q) => { await off(q); const [pw] = await points(q); await q.touchscreen.tap(pw.x, pw.y); await wait(700); };
    await tapSweep(p, tag + ' off', { reset: off, points, depth: 1, max: 40, settle: 900 });
    await tapSweep(p, tag + ' on', { reset: on, points, depth: 1, max: 110, settle: 900 });
    await keyboardCheck(p, tag + ' keyboard', { reset: on });
    try { await p.evaluate(() => deck.draw && deck.draw()); await shot(p, tag.replace(' ', '-'), { timeout: 60000 }); } catch (e) { console.log('no picture: ' + String(e).split('\n')[0]); }
    check(p.errors.length === 0, `${tag}: no errors ${p.errors.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }
}
