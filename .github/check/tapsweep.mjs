// Tap sweep: on a phone (real touch emulation), taps every control once and
// checks that nothing else happens than what the control is for.
// After each tap it looks for:
//   scroll   the window or any scrolling box moved (also a jump that springs back)
//   focus    focus landed in a text field or editor that was not tapped (opens the phone keyboard)
//   flash    a panel, menu or sheet opened and closed again by itself
//   through  the tap's click landed on something other than what was tapped
//   double   one tap made two clicks
//   move     a main part of the screen moved or changed size (printed as WARN; the app's own
//            `still` list turns these into failures)
// keyboardCheck() taps every text field, shrinks the screen like the phone keyboard does,
// and checks the field is still on screen, not covered, and its form's buttons can be reached.
import { check } from './harness.mjs';
import { setTimeout as wait } from 'node:timers/promises';

const CONTROLS = 'a[href],button,input,select,textarea,label,summary,[role=button],[role=tab],[role=checkbox],[role=switch],[role=menuitem],[role=option],[role=radio],[role=slider],[tabindex]:not([tabindex="-1"]),[onclick],[contenteditable=""],[contenteditable=true],[contenteditable=plaintext-only],canvas';

// Runs inside the page: lists the controls that can be tapped right now
function listControls({ CONTROLS, scope, skip }) {
  const root = document.querySelector(scope) || document.body;
  const path = (el) => { const p = []; for (let n = el; n && n !== document.body && n.parentElement; n = n.parentElement) { p.unshift(`${n.tagName.toLowerCase()}:nth-child(${[...n.parentElement.children].indexOf(n) + 1})`); } return 'body > ' + p.join(' > '); };
  const set = new Set(root.querySelectorAll(CONTROLS));
  for (const el of root.querySelectorAll('*')) {
    if (set.has(el)) continue;
    const c = getComputedStyle(el).cursor;
    if (c === 'pointer' && (!el.parentElement || getComputedStyle(el.parentElement).cursor !== 'pointer')) set.add(el);
  }
  const out = [];
  for (const el of set) {
    if (skip && el.closest(skip)) continue;
    if (el.disabled || el.closest('[inert],[aria-hidden=true]') || el.type === 'hidden') continue;
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    // a label's own input is tapped through the label, a hidden input is skipped
    out.push({ el, path: path(el), r });
  }
  // drop a control that sits inside another one and covers the same spot
  const keep = out.filter((a) => !out.some((b) => b !== a && b.el.contains(a.el) && Math.abs(b.r.x - a.r.x) < 3 && Math.abs(b.r.y - a.r.y) < 3 && Math.abs(b.r.width - a.r.width) < 3 && Math.abs(b.r.height - a.r.height) < 3));
  return keep.map(({ el, path }) => ({ path, label: (el.getAttribute('aria-label') || el.title || el.textContent || el.value || el.placeholder || el.id || el.className || el.tagName).toString().replace(/\s+/g, ' ').trim().slice(0, 40), tag: el.tagName.toLowerCase(), type: el.type || '', cls: el.id ? '#' + el.id : (typeof el.className === 'string' ? el.className : '') }));
}

// Runs inside the page: starts watching, returns nothing; results come from stopWatch
function startWatch({ path, regions }) {
  const el = document.querySelector(path);
  const editable = (n) => n && !n.readOnly && !n.disabled && (n.isContentEditable || n.tagName === 'TEXTAREA' || (n.tagName === 'INPUT' && !/^(button|submit|reset|checkbox|radio|range|color|file|image)$/.test(n.type)));
  const pathOf = (n) => { const p = []; for (; n && n !== document.body && n.parentElement; n = n.parentElement) p.unshift(`${n.tagName.toLowerCase()}:nth-child(${[...n.parentElement.children].indexOf(n) + 1})`); return 'body > ' + p.join(' > '); };
  const scrollers = [document.scrollingElement];
  for (const n of document.querySelectorAll('*')) {
    const s = getComputedStyle(n);
    if ((/(auto|scroll|overlay)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) || (/(auto|scroll|overlay)/.test(s.overflowX) && n.scrollWidth > n.clientWidth + 1)) scrollers.push(n);
  }
  const pos = (n) => [n.scrollTop, n.scrollLeft];
  const start = scrollers.map(pos);
  const vv0 = [visualViewport.offsetTop, visualViewport.offsetLeft, visualViewport.scale];
  // overlay-like things: fixed or absolute boxes, dialogs, menus
  const isOverlay = (n) => { if (!(n instanceof HTMLElement)) return false; if (n.matches('dialog,[role=dialog],[role=menu],[role=listbox],[popover]')) return true; const s = getComputedStyle(n); return (s.position === 'fixed' || s.position === 'absolute' || s.position === 'sticky') && n.offsetWidth >= 60 && n.offsetHeight >= 30; };
  const shown = (n) => n.isConnected && n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && n.getClientRects().length > 0 && parseFloat(getComputedStyle(n).opacity) > 0.15;
  const overlays = new Set([...document.querySelectorAll('body *')].filter(isOverlay));
  const mo = new MutationObserver((ms) => { for (const m of ms) { for (const a of m.addedNodes) { if (a.nodeType === 1) { if (isOverlay(a)) overlays.add(a); for (const d of a.querySelectorAll?.('*') || []) if (isOverlay(d)) overlays.add(d); } } if (m.type === 'attributes' && isOverlay(m.target)) overlays.add(m.target); } });
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] });
  const was = new Map([...overlays].map((n) => [n, shown(n)]));
  const seen = new Map();
  const regionEls = [...new Set([...document.querySelectorAll(['header', 'nav', 'main', 'footer', 'aside', '[role=toolbar]', '[role=tablist]', ...regions].join(','))].concat([...document.body.children]))].filter((n) => n instanceof HTMLElement && shown(n));
  if (el) regionEls.push(el);
  const box = (n) => { const r = n.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; };
  const boxes0 = regionEls.map(box);
  const maxDev = start.map(() => 0);
  const ev = [];
  const rec = (e) => ev.push({ type: e.type, t: Math.round(performance.now()), target: e.target === document ? 'document' : pathOf(e.target), inside: !!(el && e.target instanceof Node && (el.contains(e.target) || e.target.contains(el))) });
  for (const t of ['touchstart', 'touchend', 'click', 'dblclick']) document.addEventListener(t, rec, true);
  let run = true;
  const frame = () => {
    if (!run) return;
    scrollers.forEach((n, i) => { const [t, l] = pos(n); maxDev[i] = Math.max(maxDev[i], Math.abs(t - start[i][0]), Math.abs(l - start[i][1])); });
    for (const n of overlays) { if (!was.has(n)) was.set(n, false); if (shown(n)) seen.set(n, getComputedStyle(n).pointerEvents); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.__tap = { stop() {
    run = false; mo.disconnect();
    for (const t of ['touchstart', 'touchend', 'click', 'dblclick']) document.removeEventListener(t, rec, true);
    const scroll = [];
    scrollers.forEach((n, i) => { if (!n.isConnected || (n !== document.scrollingElement && !n.checkVisibility())) return; const [t, l] = pos(n); const end = Math.max(Math.abs(t - start[i][0]), Math.abs(l - start[i][1])); if (maxDev[i] > 2 || end > 2) scroll.push({ who: n === document.scrollingElement ? 'window' : (n.id ? '#' + n.id : pathOf(n)), from: start[i], to: [t, l], max: Math.round(maxDev[i]) }); });
    const vv = [visualViewport.offsetTop, visualViewport.offsetLeft, visualViewport.scale];
    if (Math.abs(vv[0] - vv0[0]) > 2 || Math.abs(vv[1] - vv0[1]) > 2 || Math.abs(vv[2] - vv0[2]) > 0.01) scroll.push({ who: 'visual viewport (zoom/pan)', from: vv0, to: vv });
    const a = document.activeElement;
    const focus = editable(a) && !(el && (el === a || el.contains(a) || (el.tagName === 'LABEL' && el.control === a))) ? (a.id ? '#' + a.id : pathOf(a)) : null;
    const flash = [];
    for (const [n, pe] of seen) if (!was.get(n) && !shown(n) && pe !== 'none' && !(n.isConnected && n.closest('[role=status],[role=alert],[aria-live]'))) flash.push(n.id ? '#' + n.id : (n.className && typeof n.className === 'string' ? '.' + n.className.split(' ')[0] : pathOf(n)));
    const move = [];
    regionEls.forEach((n, i) => { if (!n.isConnected || !shown(n)) return; const b = box(n), o = boxes0[i]; const d = Math.max(...b.map((v, k) => Math.abs(v - o[k]))); if (d > 2) move.push({ who: n === el ? 'the tapped control' : (n.id ? '#' + n.id : n.tagName.toLowerCase() + (typeof n.className === 'string' && n.className ? '.' + n.className.split(' ')[0] : '')), sel: n.id ? '#' + n.id : null, from: o.map(Math.round), to: b.map(Math.round) }); });
    const clicks = ev.filter((e) => e.type === 'click');
    const through = clicks.filter((e) => !e.inside).map((e) => e.target);
    return { scroll, focus, flash, move, clicks: clicks.length, through, rebuilt: !!el && !el.isConnected, events: ev.map((e) => e.type).join(',') };
  } };
}

const fingerprint = (page) => page.evaluate(() => {
  const vis = [...document.querySelectorAll('body *')].filter((n) => { const s = getComputedStyle(n); return (s.position === 'fixed' || n.matches('dialog,[role=dialog]')) && n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }); }).length;
  return location.href + '|' + vis + '|' + document.body.innerText.length + '|' + document.body.innerText.slice(0, 400);
});

async function tapAt(page, path) {
  const pt = await page.evaluate((p) => { const el = document.querySelector(p); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); const r = el.getBoundingClientRect(); return { x: Math.max(1, Math.min(innerWidth - 1, r.left + r.width / 2)), y: Math.max(1, Math.min(innerHeight - 1, r.top + r.height / 2)) }; }, path);
  if (pt) await page.touchscreen.tap(pt.x, pt.y);
  return !!pt;
}

// options:
//   reset(page)  brings the app to the state to sweep (called before the first tap and whenever a tap changed things)
//   scope        CSS selector of the part to sweep (default body)
//   skip         CSS selector of controls not to tap (e.g. ones that leave the app)
//   allow(info, issueType, issue)  return a reason string to accept an issue on purpose
//   still        CSS selectors of parts that must never move or resize from a tap
//   regions      more CSS selectors whose boxes are compared
//   settle       ms to watch after each tap
//   depth        how many levels of panels to open: a control whose tap shows new controls
//                is a way into a new state, and the new controls are swept there too
//   max          most taps in the whole sweep
export async function tapSweep(page, name, opts) {
  const o = { scope: 'body', skip: '', allow: () => null, still: [], regions: [], settle: 650, max: 160, depth: 2, ...opts };
  o.skip = [o.skip, 'a[href^="http"]:not([href^="http://127.0.0.1"]):not([href^="http://localhost"])'].filter(Boolean).join(',');
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  page.context().on('page', (p) => p.close().catch(() => {}));
  const tally = { tapped: 0, problems: 0, states: 0 };
  const seen = new Set();
  await sweepState(page, name, o.reset, new Set(), o.depth, o, tally, seen);
  console.log(`INFO [${name}] tap sweep total: ${tally.tapped} taps in ${tally.states} screen states, ${tally.problems} problem(s)`);
  check(tally.tapped > 0, `${name}: tap sweep tapped something`);
  return tally;
}

async function sweepState(page, name, reset, exclude, depth, o, tally, seen) {
  const { allow, still, regions, settle } = o;
  await reset(page);
  tally.states++;
  const all = await page.evaluate(listControls, { CONTROLS, scope: o.scope, skip: o.skip });
  // spots inside a canvas (3D buttons), given by the app's own check as { label, x, y }
  if (o.points && !exclude.size) for (const q of await o.points(page)) all.push({ ...q, path: await page.evaluate(([x, y]) => { let n = document.elementFromPoint(x, y); const p = []; for (; n && n !== document.body && n.parentElement; n = n.parentElement) p.unshift(`${n.tagName.toLowerCase()}:nth-child(${[...n.parentElement.children].indexOf(n) + 1})`); return 'body > ' + p.join(' > '); }, [q.x, q.y]), spot: true });
  const here = new Set(all.map((c) => c.path));
  const list = all.filter((c) => c.spot || !exclude.has(c.path));
  for (const c of all) if (c.spot) here.delete(c.path);
  let base = await fingerprint(page);
  let tapped = 0, problems = 0, needReset = false;
  const openers = [];
  for (const c of list) {
    if (tally.tapped >= o.max) { console.log(`INFO [${name}] stopped at the tap limit (${o.max})`); break; }
    if (needReset) { await reset(page); base = await fingerprint(page); needReset = false; }
    let pt;
    if (c.spot) { pt = { x: c.x, y: c.y }; } else {
    let ok = await page.evaluate((p) => { const el = document.querySelector(p); if (!el || !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false; el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); return true; }, c.path).catch(() => false);
    if (!ok) { await reset(page); base = await fingerprint(page); ok = await page.evaluate((p) => { const el = document.querySelector(p); if (!el) return false; el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); return true; }, c.path).catch(() => false); }
    if (!ok) { console.log(`INFO [${name}] gone before tap: ${c.label}`); continue; }
    await wait(120);
    // tap the middle of the visible part of the control, if nothing covers it
    pt = await page.evaluate((p) => {
      const el = document.querySelector(p), r = el.getBoundingClientRect();
      const x0 = Math.max(r.left, 0), x1 = Math.min(r.right, innerWidth), y0 = Math.max(r.top, 0), y1 = Math.min(r.bottom, innerHeight);
      if (x1 - x0 < 2 || y1 - y0 < 2) return null;
      const x = (x0 + x1) / 2, y = (y0 + y1) / 2, hit = document.elementFromPoint(x, y);
      const ok = hit && (el.contains(hit) || hit.contains(el) || (el.tagName === 'INPUT' && hit.tagName === 'LABEL' && hit.control === el) || (el.tagName === 'LABEL' && el.control === hit));
      return ok ? { x, y } : { covered: hit ? (hit.id ? '#' + hit.id : hit.tagName.toLowerCase() + '.' + hit.className) : 'nothing' };
    }, c.path);
    if (!pt || pt.covered) { if (!exclude.size) console.log(`INFO [${name}] not tappable (${pt ? 'covered by ' + pt.covered : 'off screen'}): ${c.label}`); continue; }
    }
    await page.evaluate(startWatch, { path: c.path, regions: [...regions, ...still] });
    const url0 = page.url();
    await page.touchscreen.tap(pt.x, pt.y);
    tapped++; tally.tapped++;
    await wait(settle);
    if (page.isClosed() || page.url().split('#')[0] !== url0.split('#')[0]) { console.log(`INFO [${name}] "${c.label}" left the page -> ${page.url()}`); needReset = true; continue; }
    const r = await page.evaluate(() => window.__tap ? window.__tap.stop() : null).catch(() => null);
    if (!r) { needReset = true; continue; }
    const fp = await fingerprint(page);
    const info = { ...c, ...r, state: name, changed: fp !== base };
    const report = (type, ok, what, obj) => {
      if (ok) return;
      const why = allow(info, type, what, obj);
      if (why) { console.log(`INFO [${name}] ${type} on "${c.label}" is on purpose: ${why}`); return; }
      problems++; tally.problems++; check(false, `${name}: tapping "${c.label}" ${what}`);
    };
    for (const s of r.scroll) report('scroll', false, `moved ${s.who} from ${JSON.stringify(s.from)} to ${JSON.stringify(s.to)} (most ${s.max ?? '?'}px)`, s);
    report('focus', !r.focus, `put focus in ${r.focus} (opens the keyboard)`);
    for (const f of r.flash) report('flash', false, `opened ${f} and it closed again by itself`);
    if (r.through.length) console.log(`NOTE [${name}] "${c.label}" sent its click to ${r.through.join(', ')} (events ${r.events})`);
    if (r.clicks > 1) console.log(`NOTE [${name}] "${c.label}" made ${r.clicks} clicks`);
    for (const m of r.move) {
      const strict = m.sel && still.includes(m.sel);
      if (strict) report('move', false, `moved/resized ${m.who} ${JSON.stringify(m.from)} -> ${JSON.stringify(m.to)}`, m);
      else if (!allow(info, 'move', '', m)) console.log(`WARN [${name}] "${c.label}" moved/resized ${m.who} ${JSON.stringify(m.from)} -> ${JSON.stringify(m.to)}`);
    }
    if (fp !== base) {
      needReset = true;
      if (depth > 0) {
        const after = await page.evaluate(listControls, { CONTROLS, scope: o.scope, skip: o.skip });
        const added = after.map((x) => x.path).filter((p) => !here.has(p) && !exclude.has(p));
        const key = added.slice().sort().join('|');
        if (added.length && !seen.has(key)) { seen.add(key); openers.push({ c, added: added.length }); }
      }
    }
  }
  console.log(`INFO [${name}] ${tapped} of ${list.length} controls tapped, ${problems} problem(s)`);
  for (const { c } of openers) {
    if (tally.tapped >= o.max) break;
    const sub = async (p) => { await reset(p); if (c.spot) await p.touchscreen.tap(c.x, c.y); else await tapAt(p, c.path); await wait(settle); };
    await sweepState(page, `${name} > ${c.label.slice(0, 24)}`, sub, new Set([...exclude, ...here]), depth - 1, o, tally, seen);
  }
}

// Taps each text field, then shrinks the screen the way the phone keyboard does.
//   kb   screen height with the keyboard up
//   keep(page, fieldPath) optional: returns CSS selectors that must stay reachable
export async function keyboardCheck(page, name, { reset, scope = 'body', skip = '', kb, keep = 'button[type=submit]' } = {}) {
  await reset(page);
  const vp = page.viewportSize();
  kb ||= Math.round(vp.height * (vp.height > vp.width ? 0.545 : 0.5));
  const fields = await page.evaluate(({ scope, skip }) => {
    const path = (el) => { const p = []; for (let n = el; n && n !== document.body && n.parentElement; n = n.parentElement) p.unshift(`${n.tagName.toLowerCase()}:nth-child(${[...n.parentElement.children].indexOf(n) + 1})`); return 'body > ' + p.join(' > '); };
    return [...(document.querySelector(scope) || document.body).querySelectorAll('textarea,input,[contenteditable=""],[contenteditable=true],[contenteditable=plaintext-only]')]
      .filter((n) => !(skip && n.closest(skip)) && !(n.tagName === 'INPUT' && /^(button|submit|reset|checkbox|radio|range|color|file|image|hidden)$/.test(n.type)) && !n.disabled && n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && n.getBoundingClientRect().width > 4)
      .map((n) => ({ path: path(n), label: (n.getAttribute('aria-label') || n.placeholder || n.id || n.name || n.tagName).slice(0, 30) }));
  }, { scope, skip });
  let n = 0;
  for (const f of fields) {
    await reset(page);
    const pt = await page.evaluate((p) => { const el = document.querySelector(p); if (!el) return null; el.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = el.getBoundingClientRect(); const x = r.left + Math.min(r.width / 2, 40), y = r.top + Math.min(r.height / 2, 20); return y > 0 && y < innerHeight ? { x, y } : null; }, f.path);
    if (!pt) continue;
    await page.touchscreen.tap(pt.x, pt.y); await wait(250);
    const focused = await page.evaluate((p) => document.activeElement === document.querySelector(p), f.path);
    if (!focused) { console.log(`INFO [${name}] tapping field "${f.label}" did not focus it`); continue; }
    await page.setViewportSize({ width: vp.width, height: kb });
    await wait(450);
    // the phone scrolls the focused field into view by itself; do the same, then look
    const res = await page.evaluate(({ p, keep }) => {
      const el = document.querySelector(p);
      if (document.activeElement !== el) return { lost: true };
      el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      const r = el.getBoundingClientRect();
      const y = Math.min(Math.max(r.top + 12, 0), innerHeight - 1), x = Math.min(Math.max(r.left + Math.min(r.width / 2, 40), 0), innerWidth - 1);
      const hit = document.elementFromPoint(x, y);
      const onScreen = r.top < innerHeight - 8 && r.top + Math.min(r.height, 24) > 0;
      const covered = !hit || !(el.contains(hit) || hit === el || hit.contains(el));
      const box = el.closest('dialog,[role=dialog],form,.sheet,.modal,.panel') || el.parentElement;
      const missing = [];
      for (const k of box ? box.querySelectorAll(keep) : []) {
        if (!k.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
        const kr0 = k.getBoundingClientRect();
        let kr = kr0;
        if (kr.bottom > innerHeight || kr.top < 0) { k.scrollIntoView({ block: 'nearest', behavior: 'instant' }); kr = k.getBoundingClientRect(); el.focus({ preventScroll: true }); }
        if (kr.bottom > innerHeight + 1 || kr.top < -1) missing.push(k.id || k.textContent.trim().slice(0, 20));
      }
      return { onScreen, covered: covered ? (hit ? (hit.id || hit.tagName + '.' + hit.className) : 'nothing') : null, missing, top: Math.round(r.top), h: Math.round(r.height), ih: innerHeight };
    }, { p: f.path, keep: typeof keep === 'function' ? keep(f) : keep });
    await page.setViewportSize(vp); await wait(200);
    n++;
    if (res.lost) { check(false, `${name}: field "${f.label}" lost focus when the keyboard opened`); continue; }
    check(res.onScreen && !res.covered, `${name}: field "${f.label}" stays visible with the keyboard up (top ${res.top}, height ${res.h}, screen ${res.ih}${res.covered ? ', covered by ' + res.covered : ''})`);
    if (res.missing.length) check(false, `${name}: with the keyboard up, "${f.label}" can't reach ${res.missing.join(', ')}`);
  }
  console.log(`INFO [${name}] keyboard check: ${n} of ${fields.length} fields`);
  return n;
}

// A reset that starts the app from empty: reloads it with its saved data wiped first.
//   dbs: the app's IndexedDB names. keep: localStorage keys to keep (e.g. a "seen the intro" flag)
export async function freshReset(page, url, ready, { dbs = [], keep = [], seed } = {}) {
  if (!page.__wipe) {
    page.__wipe = true;
    await page.addInitScript(({ dbs, keep }) => {
      if (window.name !== '__wipe') return;
      window.name = '';
      const k = Object.fromEntries(keep.map((x) => [x, localStorage.getItem(x)]));
      localStorage.clear(); sessionStorage.clear();
      for (const [x, v] of Object.entries(k)) if (v != null) localStorage.setItem(x, v);
      for (const d of dbs) indexedDB.deleteDatabase(d);
    }, { dbs, keep });
  }
  return async (p) => {
    await p.evaluate(() => { window.name = '__wipe'; }).catch(() => {});
    await p.goto(url, { waitUntil: 'load' });
    await ready(p);
    if (seed) await seed(p);
  };
}
