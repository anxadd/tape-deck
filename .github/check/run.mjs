// Browser check for Tape Deck. Runs on GitHub Actions for claude/** branches only.
// Real audio can't be heard here, but the audio engine runs, so states, positions and errors can be checked.
import { serve, browser, open, shot, check, done, PHONE, LAPTOP, PHONE_LANDSCAPE } from './harness.mjs';
import { chromium } from '/tmp/pw/node_modules/playwright/index.mjs';
import { setTimeout as wait } from 'node:timers/promises';
import { writeFileSync, mkdirSync } from 'node:fs';

const srv = await serve('.');
const b = await browser();
const KP = 1.255, KEYS = ['rec', 'rew', 'play', 'ff', 'stop', 'pause', 'eject'], RACK = [-4.98, -5.71, -6.44, -7.17];
const UTIL = { shuffle: [-.96, .45], repeat: [0, .45], eco: [.96, .45], night: [-.96, -.32], sleep: [0, -.32], setup: [.96, -.32] };

const ready = async page => { await page.waitForFunction(() => window.deck && !document.getElementById('msg'), null, { timeout: 90000 }); await wait(600) };
const st = (page, fn, arg) => page.evaluate(fn, arg);
const pt = (page, sec, x, y, z = .1) => page.evaluate(([s, x, y, z]) => deck.where(s, x, y, z), [sec, x, y, z]);
const touch = async (page, sec, x, y, z) => { const [px, py] = await pt(page, sec, x, y, z); if (page.coarse) await page.touchscreen.tap(px, py); else await page.mouse.click(px, py); await wait(250) };
const hold = async (page, sec, x, y, ms) => { const [px, py] = await pt(page, sec, x, y); await page.mouse.move(px, py); await page.mouse.down(); await wait(ms); await page.mouse.up(); await wait(250) };
const key = (page, id) => touch(page, 'keys', (KEYS.indexOf(id) - 3) * KP, -3.02);
const util = (page, id) => touch(page, 'util', UTIL[id][0], UTIL[id][1] - .07);
const power = page => touch(page, 'head', 3.0, 9.98);
const until = async (page, fn, ms = 15000, arg = null) => { try { await page.waitForFunction(fn, arg, { timeout: ms, polling: 100 }); return true } catch { return false } };
const panel = page => page.evaluate(() => deck.D.msg?.text || '');
const drawerIs = (page, title) => until(page, t => document.getElementById('drawer')?.open && document.getElementById('dt').textContent === t, 5000, title);
const back = async page => { await wait(600); await page.goBack(); await wait(700) }; // a person's swipe comes a moment after the last tap
const fps = page => page.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(), f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(Math.round(n / 2)) }; requestAnimationFrame(f) }));
const PHONE1 = { ...PHONE, deviceScaleFactor: 1 }, LAPTOP1 = LAPTOP;
// The graphics here are software-drawn at a frame or two a second, which would slow the machine to a third of real time.
// With clock: true the page skips its own frame loop and a steady clock runs the machine in real time instead, drawing now and then.
const CLOCK = `window.manualClock = true; addEventListener('DOMContentLoaded', () => { let last = performance.now(), drawn = 0; setInterval(() => { if (!window.deck) return; const now = performance.now(), dt = Math.min(.25, (now - last) / 1000); last = now; const n = Math.ceil(dt / .034); for (let i = 0; i < n; i++) deck.step(dt / n); if (now - drawn > 1500) { drawn = performance.now(); deck.draw() } }, 40) })`;
const live = new Set(), go = async (b, vp, name, { clock = false } = {}) => {
  const { width, height, ...rest } = vp, ctx = await b.newContext({ viewport: { width, height }, ...rest }); live.add(ctx); if (clock) await ctx.addInitScript(CLOCK);
  const page = await ctx.newPage(); page.errors = []; page.clock2 = clock; page.coarse = !!vp.hasTouch;
  page.on('pageerror', e => { page.errors.push(String(e)); console.log(`PAGEERROR [${name}] ${e}`) }); page.on('console', m => { if (m.type() === 'error') { page.errors.push(m.text()); console.log(`CONSOLEERROR [${name}] ${m.text()}`) } });
  await page.goto(srv.url, { waitUntil: 'load' }); return page };
// a picture that can't be taken in time is skipped, it never stops the checks (software graphics are slow here)
const pic = async (page, name) => { try { await shot(page, name, { timeout: 60000 }) } catch (e) { console.log(`no picture ${name}: ${String(e).split('\n')[0]}`) } };
const snap = async (page, name) => { if (page.clock2) await page.evaluate(() => deck.draw()).catch(() => { }); await pic(page, name) };
// short tones as WAV files, so there are "songs" to add
const wav = (secs, f = 440) => { const sr = 22050, n = sr * secs, d = Buffer.alloc(44 + n * 2); d.write('RIFF', 0); d.writeUInt32LE(36 + n * 2, 4); d.write('WAVEfmt ', 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write('data', 36); d.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) d.writeInt16LE(Math.round(Math.sin(i / sr * f * 2 * Math.PI) * 9000), 44 + i * 2); return d };
const SONGS = ['01 First.wav', '02 Second.wav', '03 Third.wav'].map(n => '/tmp/songs/My Album/' + n);
mkdirSync('/tmp/songs/My Album', { recursive: true }); SONGS.forEach((p, i) => writeFileSync(p, wav(12 - i, 440 + i * 110)));

// the whole machine on screen at every size, nothing to scroll
async function fits(page, name) {
  await until(page, () => deck.layout.wide === innerWidth / innerHeight > 1 && deck.renderer.domElement.width > 0, 15000); await wait(300);
  const r = await page.evaluate(() => { const L = deck.layout, p = L.pos.head, xs = [], ys = [], top = L.PH / 2 + (L.wide && L.handle ? 1.7 : 0);
    for (const [x, y] of [[-L.PW / 2 - .5, top], [L.PW / 2 + .5, top], [-L.PW / 2 - .5, -L.PH / 2], [L.PW / 2 + .5, -L.PH / 2]]) { const [a, b] = deck.where('head', x - p[0], y - p[1], .1); xs.push(a); ys.push(b) }
    const se = document.scrollingElement; return { xs, ys, w: innerWidth, h: innerHeight, sw: se.scrollWidth, sh: se.scrollHeight, wide: L.wide } });
  const inside = r.xs.every(x => x >= -2 && x <= r.w + 2) && r.ys.every(y => y >= -2 && y <= r.h + 2);
  const fill = Math.max((Math.max(...r.xs) - Math.min(...r.xs)) / r.w, (Math.max(...r.ys) - Math.min(...r.ys)) / r.h);
  check(inside, `${name}: whole deck on screen (${r.wide ? 'boombox' : 'tall'}) x ${Math.round(Math.min(...r.xs))}..${Math.round(Math.max(...r.xs))} of ${r.w}, y ${Math.round(Math.min(...r.ys))}..${Math.round(Math.max(...r.ys))} of ${r.h}`);
  check(fill > .85, `${name}: deck fills the screen (${Math.round(fill * 100)}%)`);
  check(r.sw <= r.w && r.sh <= r.h, `${name}: nothing to scroll`);
}
// one page at a time: a deck left running elsewhere would slow the next one to a crawl
const section = async (name, fn) => { console.log(`--- ${name}`); try { await fn() } catch (e) { check(false, `${name}: crashed: ${String(e).split('\n')[0]}`) } finally { for (const c of live) await c.close().catch(() => { }); live.clear() } };

// ---------- 1. sizes: phones of every size, phones on their side, tablets, laptops ----------
await section('sizes', async () => {
  const page = await go(b, { ...PHONE1, width: 360, height: 640 }, 'phone-sizes'); await ready(page);
  for (const [w, h, s] of [[360, 640, 1], [320, 568, 0], [375, 667, 0], [390, 844, 0], [412, 915, 0], [430, 932, 0], [360, 780, 0], [768, 1024, 1], [640, 360, 1], [844, 390, 1], [932, 430, 0]]) {
    await page.setViewportSize({ width: w, height: h }); await wait(900); await fits(page, `phone ${w}x${h}`); if (s) await pic(page, `size-${w}x${h}`);
  }
  check(page.errors.length === 0, 'phone sizes: no errors'); await page.context().close();
  const lap = await go(b, LAPTOP, 'laptop-sizes'); await ready(lap);
  for (const [w, h, s] of [[1440, 900, 0], [1366, 768, 0], [1280, 720, 0], [1920, 1080, 0], [1024, 768, 1], [2560, 1080, 0], [1000, 1000, 0]]) { await lap.setViewportSize({ width: w, height: h }); await wait(900); await fits(lap, `laptop ${w}x${h}`); if (s) await pic(lap, `size-${w}x${h}`) }
  check(lap.errors.length === 0, 'laptop sizes: no errors'); await lap.context().close();
});

await section('phone look', async () => {
  const page = await go(b, PHONE, 'phone-look'); await ready(page); await power(page); await key(page, 'play'); await until(page, () => deck.D.run === 'play' && deck.Sound.pos() > .3, 30000); await wait(2500); await pic(page, 'phone-playing-sharp'); await page.context().close();
  const lp = await go(b, PHONE_LANDSCAPE, 'phone-landscape'); await ready(lp); await wait(1500); await pic(lp, 'phone-landscape-sharp');
});

// ---------- 2. phone: every control with real taps ----------
await section('phone controls', async () => {
  const page = await go(b, PHONE1, 'phone', { clock: true }); await ready(page); const url = page.url(); console.log(`frames a second here: ${await fps(page)}`);
  check(await st(page, () => !deck.D.power), 'starts switched off');
  await power(page); check(await st(page, () => deck.D.power), 'power switch turns it on');
  check(await until(page, () => deck.Sound.ac && deck.Sound.ac.state === 'running', 4000), 'audio engine running after a tap');
  await key(page, 'play'); check(await until(page, () => deck.D.run === 'play' && deck.Sound.pos() > .5, 12000), 'PLAY plays the built-in tape');
  const p1 = await st(page, () => deck.tapes[deck.D.cur].pos); await wait(1500); const p2 = await st(page, () => deck.tapes[deck.D.cur].pos); check(p2 > p1 + .8, `tape moves while playing (${p1.toFixed(1)} -> ${p2.toFixed(1)})`);
  check(await until(page, () => navigator.mediaSession.metadata?.title === 'Night Drive' && navigator.mediaSession.playbackState === 'playing', 3000), 'lock screen shows the tape and "playing"');
  await snap(page, 'phone-playing');
  await key(page, 'pause'); check(await until(page, () => deck.D.run === null), 'PAUSE stops the tape');
  check(await until(page, () => navigator.mediaSession.playbackState === 'paused', 3000), 'lock screen shows paused');
  await key(page, 'pause'); check(await until(page, () => deck.D.run === 'play'), 'PAUSE again plays on');
  await key(page, 'ff'); check(await until(page, () => deck.D.run === 'ff'), 'F.FWD winds');
  await wait(800); await key(page, 'rew'); check(await until(page, () => deck.D.run === 'rew'), 'REWIND winds back');
  await key(page, 'stop'); check(await until(page, () => deck.D.run === null && !deck.keys.some(k => k.latched)), 'STOP releases every key');
  await st(page, () => deck.remote.play()); check(await until(page, () => deck.D.run === 'play'), 'lock screen play');
  await st(page, () => deck.remote.pause()); check(await until(page, () => deck.D.run === null), 'lock screen pause');
  await st(page, () => deck.remote.play()); check(await until(page, () => deck.D.run === 'play'), 'lock screen play after pause');
  await st(page, () => deck.remote.stop()); await until(page, () => deck.D.run === null);
  await key(page, 'eject'); check(await until(page, () => deck.D.doorOpen && !deck.D.busy), 'EJECT opens the door');
  await snap(page, 'phone-door-open');
  await touch(page, 'bay', 0, 6.18); check(await until(page, () => deck.tapes[0].side === 'B' && !deck.D.busy, 5000), 'tapping the tape turns it to side B');
  await key(page, 'play'); check(await until(page, () => !deck.D.doorOpen && deck.D.run === 'play', 10000), 'PLAY with the door open closes it and plays side B');
  await touch(page, 'rack', 0, RACK[1]); check(await until(page, () => deck.D.cur === 1 && !deck.D.busy && deck.D.run === 'play', 12000), 'tapping another cassette swaps it in and plays on');
  await touch(page, 'rack', 0, RACK[1]); check(await until(page, () => deck.D.cur === null && !deck.D.busy, 8000), 'tapping the loaded cassette puts it away');
  await key(page, 'play'); check(await until(page, () => deck.D.msg?.text === 'NO TAPE', 3000), 'PLAY with no tape says NO TAPE');
  await touch(page, 'rack', 0, RACK[2]); await until(page, () => deck.D.cur === 2 && !deck.D.busy, 8000);
  await touch(page, 'ctrl', -3.89 + 1.145, -.96); check(await st(page, () => deck.Sound.mode === 'stadium' && deck.MEM.mode === 'stadium'), 'STADIUM sound');
  await touch(page, 'ctrl', -3.89 + 2.29, -.96); check(await st(page, () => deck.Sound.mode === 'radio'), 'OLD RADIO sound');
  await touch(page, 'ctrl', -3.89 + 3.435, -.96); check(await st(page, () => deck.Sound.mode === 'phone' && deck.MEM.mode === 'phone'), 'PHONE sound');
  await touch(page, 'ctrl', -3.89, -.96); check(await st(page, () => deck.Sound.mode === 'clean'), 'CLEAN sound');
  { const v0 = await st(page, () => deck.D.volume), [cx, cy] = await pt(page, 'ctrl', 3.02, -.45, .6), r = 30; await page.mouse.move(cx - r, cy); await page.mouse.down(); for (let a = 180; a >= 70; a -= 10) { await page.mouse.move(cx + r * Math.cos(a * Math.PI / 180), cy - r * Math.sin(a * Math.PI / 180)); await wait(16) } await page.mouse.up(); const v1 = await st(page, () => deck.D.volume); check(v1 > v0 + .05 || v1 === 1, `turning the volume knob clockwise turns it up (${v0.toFixed(2)} -> ${v1.toFixed(2)})`) }
  await util(page, 'night'); check(await st(page, () => deck.D.night && document.body.classList.contains('night')), 'NIGHT on'); await wait(1500); await snap(page, 'phone-night'); await util(page, 'night'); check(await st(page, () => !deck.D.night), 'NIGHT off');
  await util(page, 'eco'); check(await st(page, () => deck.MEM.eco), 'ECO on'); await util(page, 'eco'); check(await st(page, () => !deck.MEM.eco), 'ECO off');
  await util(page, 'shuffle'); check(await st(page, () => deck.MEM.shuffle), 'SHUFFLE on'); await util(page, 'shuffle');
  await util(page, 'repeat'); check(await st(page, () => deck.MEM.repeat === 1), 'REPEAT all'); await util(page, 'repeat'); check(await st(page, () => deck.MEM.repeat === 2), 'REPEAT one'); await util(page, 'repeat'); check(await st(page, () => deck.MEM.repeat === 0), 'REPEAT off');
  await util(page, 'sleep'); check(await st(page, () => deck.D.sleep === 15), 'SLEEP 15'); for (let i = 0; i < 3; i++) await util(page, 'sleep'); check(await st(page, () => deck.D.sleep === 0), 'SLEEP cycles back to off');
  await util(page, 'sleep'); await st(page, () => { deck.D.sleepEnd = Date.now() - 1; deck.checkSleep() }); check(await until(page, () => !deck.D.power), 'sleep timer switches the deck off'); await power(page); await until(page, () => deck.D.power);
  await util(page, 'setup'); await wait(400); check(await st(page, () => document.getElementById('drawer').open), 'SETUP stays open after the tap that opened it'); check(await drawerIs(page, 'Setup'), 'SETUP opens'); await snap(page, 'phone-setup');
  await back(page); check(await st(page, () => !document.getElementById('drawer').open) && page.url() === url, 'back closes Setup and stays in the app');
  await touch(page, 'rack', 0, RACK[3]); check(await drawerIs(page, 'Your tapes'), 'Your tapes opens'); await snap(page, 'phone-your-tapes-empty');
  await page.setInputFiles('#file', SONGS);
  check(await until(page, () => deck.DB.list.some(x => x.kind === 'album' && x.kept), 15000), 'added songs are kept as an album');
  check(await until(page, () => deck.D.cur === 3 && deck.D.run === 'play', 15000), 'the new album plays');
  await wait(1200); await key(page, 'ff'); check(await until(page, () => deck.D.track === 1 && deck.D.run === 'play', 12000), 'F.FWD jumps to the next song');
  await until(page, () => deck.own.pos > 5); await key(page, 'rew'); check(await until(page, () => deck.D.track === 1 && deck.D.run === 'play' && deck.own.pos < 1.5, 12000), 'REWIND goes back to the start of the song');
  check(await until(page, () => deck.D.track === 2 && deck.D.run === 'play', 15000), 'songs run on to the next one');
  await touch(page, 'rack', 0, RACK[3]); await drawerIs(page, 'Your tapes'); await page.click('.recs .s:has-text("Songs")'); await wait(300); await snap(page, 'phone-your-tapes');
  await page.click('text=Make a mixtape'); check(await drawerIs(page, 'New mixtape'), 'mixtape sheet opens'); await wait(500); console.log('history at the mixtape sheet: ' + await st(page, () => JSON.stringify([history.length, history.state])));
  await back(page); check(await drawerIs(page, 'Your tapes'), `back from the mixtape sheet returns to the list (${await st(page, () => JSON.stringify([document.getElementById('drawer').open, document.getElementById('dt').textContent, history.length, history.state]))})`); if (!await st(page, () => document.getElementById('drawer').open)) { await touch(page, 'rack', 0, RACK[3]); await drawerIs(page, 'Your tapes') }
  await page.click('.recs .s:has-text("Rename")'); await drawerIs(page, 'Rename tape'); await page.fill('dialog input', 'A really long album name that goes on and on'); await page.click('text=Write it on the label');
  check(await st(page, () => deck.DB.list[0].name.startsWith('A really long')), 'rename writes the new name');
  await back(page); check(await st(page, () => !document.getElementById('drawer').open) && page.url() === url, 'back closes the list, still in the app');
  await util(page, 'setup'); await drawerIs(page, 'Setup');
  const dl = page.waitForEvent('download', { timeout: 15000 }).catch(() => null); await page.click('text=Save a backup file'); const file = await dl; check(!!file, 'backup downloads a file');
  if (file) { await file.saveAs('/tmp/backup.tapes'); await st(page, async () => { deck.press('stop'); deck.lift(); for (const r of [...deck.DB.list]) await deck.DB.del(r) }); await page.setInputFiles('#restore', '/tmp/backup.tapes'); check(await until(page, () => /Restored/.test(document.querySelector('#din [role=status]')?.textContent || ''), 10000), 'restoring the backup brings the album back') }
  await back(page);
  check(page.errors.length === 0, 'phone controls: no errors');
  await page.context().close();
});

// ---------- 3. FM radio: tuning, presets, dead stations, offline ----------
await section('radio', async () => {
  const page = await go(b, PHONE1, 'radio', { clock: true });
  await page.route(u => !u.hostname.startsWith('127.'), r => r.abort()); // every station is off air
  await ready(page); await power(page); await wait(300);
  await touch(page, 'ctrl', -.44, .16); check(await st(page, () => deck.D.src === 'fm'), 'FM button switches to the radio');
  check(await until(page, () => deck.Sound.fmState !== 'off'), `radio starts tuning (${await st(page, () => JSON.stringify({ fm: deck.Sound.fmState, on: deck.D.fmOn, since: +(deck.state.T - deck.D.onAt).toFixed(1) }))})`);
  await touch(page, 'tune', -.64 + 1.5, 0); await wait(400); const f = await st(page, () => deck.D.freq); check(f > 90, `tapping the dial tunes (${f.toFixed(1)} MHz)`);
  check(await until(page, () => deck.Sound.fmState === 'none' || deck.Sound.fmState === 'static', 20000), `a dead stream gives up instead of hanging (${await st(page, () => deck.Sound.fmState)})`);
  await wait(800); await snap(page, 'radio-dead');
  await key(page, 'ff'); const f2 = await st(page, () => deck.D.freq); check(Math.abs(f2 - f) > .1, 'F.FWD on FM jumps to the next station');
  await hold(page, 'tune', -2 * 1.72, -.78, 1000); check(await st(page, () => deck.MEM.presets[0] != null), 'holding preset 1 saves the station');
  await key(page, 'ff'); await touch(page, 'tune', -2 * 1.72, -.78); await wait(300); check(await st(page, () => Math.abs(deck.D.freq - deck.MEM.presets[0]) < .01), 'tapping preset 1 tunes back');
  await touch(page, 'tune', -1.72, -.78); check(await panel(page) === 'EMPTY', 'an empty preset says how to save one');
  await page.context().setOffline(true); await key(page, 'ff');
  check(await until(page, () => /NO INTERNET/.test(deck.panel()[2]), 20000), `offline radio says there is no internet (${await st(page, () => deck.panel().join(' / '))})`); await snap(page, 'radio-offline');
  check(await st(page, () => deck.D.src === 'fm' && deck.D.power), 'offline radio keeps the deck working');
  await page.context().setOffline(false);
  await touch(page, 'ctrl', -1.5, .16); check(await st(page, () => deck.D.src === 'tape'), 'TAPE button goes back to the tape');
  check(page.errors.filter(e => !/ERR_|net::|Failed to load/.test(e)).length === 0, 'radio: no errors (other than the blocked streams)');
  await page.context().close();
});

// ---------- 4. microphone: missing, then allowed ----------
await section('mic missing', async () => {
  const page = await go(b, PHONE1, 'mic-missing', { clock: true }); await ready(page); await power(page); await wait(300);
  await key(page, 'rec'); check(await until(page, () => deck.D.msg && /MIC/.test(deck.D.msg.text) && !deck.D.asking, 8000), `REC with no microphone says why (${await panel(page)})`);
  check(await st(page, () => !deck.D.rec && !deck.keys.find(k => k.id === 'rec').latched), 'REC key does not stay down without a mic');
  await wait(500); await snap(page, 'mic-missing');
  check(page.errors.length === 0, 'mic missing: no errors'); await page.context().close();
});
await section('mic', async () => {
  const fb = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const page = await go(fb, PHONE1, 'mic', { clock: true }); await page.context().grantPermissions(['microphone']); await ready(page); await power(page); await wait(2200);
  await key(page, 'rec'); check(await until(page, () => deck.D.run === 'rec' && deck.D.rec?.on, 15000), 'REC records on a blank tape');
  await wait(3000); await snap(page, 'mic-recording');
  await key(page, 'stop'); check(await until(page, () => deck.DB.list.some(x => /^Recording/.test(x.name)), 8000), 'STOP keeps the recording');
  check(await drawerIs(page, 'Name this tape'), 'asks for a name');
  await back(page); check(await st(page, () => !document.getElementById('drawer').open), 'back closes the naming sheet');
  await key(page, 'play'); check(await until(page, () => deck.D.run === 'play' || deck.D.run === 'rew', 8000), 'the recording plays back');
  check(page.errors.length === 0, 'mic: no errors'); await fb.close();
});

// ---------- 5. screen off: the song moves to the plain player and comes back ----------
await section('pocket', async () => {
  const page = await go(b, PHONE1, 'pocket', { clock: true }); await ready(page); await power(page); await key(page, 'play');
  await until(page, () => deck.D.run === 'play' && deck.Sound.pos() > 1, 12000); await wait(4000);
  const hide = h => page.evaluate(h => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => h ? 'hidden' : 'visible' }); document.dispatchEvent(new Event('visibilitychange')) }, h);
  await hide(true); await wait(3000); console.log('pocket: ' + await st(page, () => JSON.stringify({ printed: deck.Sound.printed(), print: !!deck.tapes[deck.D.cur].buf?.print, look: deck.tapes[deck.D.cur].buf?.look, pocket: deck.Sound.pocket, run: deck.D.run }))); check(await until(page, () => deck.Sound.pocket && deck.Sound.isPlain(), 20000), 'screen off: the tape carries on in the plain player');
  const a = await st(page, () => deck.Sound.pos()); await wait(2000); const c = await st(page, () => deck.Sound.pos()); check(c > a + 1, `screen off: still playing (${a?.toFixed(1)} -> ${c?.toFixed(1)})`);
  await st(page, () => deck.quiet.pause()); await wait(1000); await st(page, () => deck.remote.play()); await wait(1500); check(await st(page, () => !deck.quiet.paused), 'a call paused the player: lock screen play starts it again');
  const a2 = await st(page, () => deck.Sound.pos()); await wait(1500); check(await st(page, () => deck.Sound.pos()) > a2 + .8, 'and it plays on');
  await hide(false); check(await until(page, () => !deck.Sound.pocket && !deck.Sound.isPlain() && deck.D.run === 'play', 8000), 'screen on: back to the full sound engine, still playing');
  check(page.errors.length === 0, 'pocket: no errors'); await page.context().close();
});

// ---------- 6. laptop, offline, reopen where you left off ----------
await section('laptop', async () => {
  const page = await go(b, LAPTOP, 'laptop'); await ready(page);
  await power(page); await key(page, 'play'); await until(page, () => deck.D.run === 'play', 12000); await wait(1500);
  await pic(page, 'laptop-playing');
  await util(page, 'setup'); await drawerIs(page, 'Setup'); await page.click('.skins button:nth-child(4)'); await wait(1500); await page.keyboard.press('Escape'); await wait(1000); await pic(page, 'laptop-clear');
  check(await st(page, () => deck.MEM.skin === 'clear'), 'finish changes to see-through');
  await page.evaluate(() => navigator.serviceWorker.ready); await wait(1500);
  await key(page, 'stop'); await wait(400); await st(page, () => deck.saveSpot());
  await page.context().setOffline(true); await page.reload(); await ready(page);
  check(await st(page, () => deck.MEM.skin === 'clear'), 'offline reload: the app opens with the chosen finish');
  check(await st(page, () => deck.tapes[0].pos > 1), 'reopens where you left off');
  check(page.errors.length === 0, 'laptop: no errors'); await page.context().close();
});

// ---------- 7. which radio stations are on air right now (from GitHub's servers, so only a rough guide) ----------
await section('stations', async () => {
  const src = (await import('node:fs')).readFileSync('js/deck.js', 'utf8'), list = [...src.matchAll(/\{ f: ([\d.]+), n: '([^']+)', u: (Z \+ )?'([^']+)' \}/g)].map(m => ({ f: m[1], n: m[2], u: (m[3] ? 'https://stream.zeno.fm/' : '') + m[4] }));
  const res = await Promise.all(list.map(async x => { try { const r = await fetch(x.u, { headers: { Origin: 'https://anxadd.github.io' }, signal: AbortSignal.timeout(12000) }), rd = r.body?.getReader(), c = rd ? await Promise.race([rd.read(), wait(8000).then(() => null)]) : null; rd?.cancel().catch(() => { });
    return { ...x, status: r.status, type: r.headers.get('content-type'), cors: r.headers.get('access-control-allow-origin'), bytes: c?.value?.length || 0 } } catch (e) { return { ...x, status: 'failed ' + (e.cause?.code || e.name) } } }));
  for (const r of res) console.log(`STATION ${r.f} ${r.n}: ${r.status} ${r.type || ''} cors=${r.cors || 'none'} first=${r.bytes || 0}B`);
  const on = res.filter(r => r.status === 200 && r.bytes > 0).length; check(on >= list.length - 3, `${on} of ${list.length} stations sending sound from here`);
});

// ---------- tap sweep: every control tapped once on a phone, nothing else may happen ----------
await section('tap sweep', async () => { await (await import('./taps.mjs')).default(b, srv.url, { CLOCK }); });
await b.close();
srv.stop();
done();
