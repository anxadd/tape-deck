// Sits next to page.js on the music site: works out what is playing, reports it, and carries out the deck's keys.
(() => {
  if (globalThis.__tapeDeckPlayer) return; globalThis.__tapeDeckPlayer = true;
  const id = 'tapedeck:' + crypto.randomUUID(), $ = s => document.querySelector(s);
  // the shared tab names itself, but only to the Tape Deck
  try { navigator.mediaDevices.setCaptureHandleConfig({ handle: id, exposeOrigin: false, permittedOrigins: ['https://anxadd.github.io'] }) } catch { }

  const ask = (action, extra) => { let r = null; const f = e => { r = JSON.parse(e.detail) }; document.addEventListener('tapedeck-tell', f); document.dispatchEvent(new CustomEvent('tapedeck-ask', { detail: JSON.stringify({ action, extra }) })); document.removeEventListener('tapedeck-tell', f); return r };
  // YouTube keeps its player on the page; Spotify hides it, so there the site's own controls are used
  const media = () => { for (const s of ['#movie_player video', '#shorts-player video', 'ytmusic-player video', 'video.html5-main-video']) { const v = $(s); if (v && v.readyState > 0) return v } return null };
  // buttons to press if a site has not offered its controls yet
  const BTN = { play: '[data-testid="control-button-playpause"]', pause: '[data-testid="control-button-playpause"]', nexttrack: '[data-testid="control-button-skip-forward"], ytmusic-player-bar .next-button, .ytp-next-button', previoustrack: '[data-testid="control-button-skip-back"], ytmusic-player-bar .previous-button, .ytp-prev-button' };
  const click = a => { const b = [...document.querySelectorAll(BTN[a])].find(b => !b.disabled && b.getAttribute('aria-disabled') !== 'true' && b.offsetParent !== null); b?.click(); return !!b };
  const clock = s => { const t = $(s)?.textContent.trim(); return t && /^-?[\d:]+$/.test(t) ? t.replace('-', '').split(':').reduce((a, x) => a * 60 + +x, 0) : 0 };

  const read = () => {
    const v = media(), s = ask() || {}, yt = document.title.replace(/^\(\d+\)\s*/, '').replace(/ - YouTube( Music)?$/, '');
    return { playing: v ? !v.paused && !v.ended : s.state === 'playing', title: s.title || (v ? yt : ''), artist: s.artist || '', pos: v ? v.currentTime : s.pos || clock('[data-testid="playback-position"]'), dur: (v && isFinite(v.duration) ? v.duration : s.dur) || clock('[data-testid="playback-duration"]'), seek: v ? isFinite(v.duration) : !!s.can?.includes('seekto') };
  };
  const send = m => { try { chrome.runtime.sendMessage(m)?.catch?.(() => { }) } catch { clearInterval(beat) } }; // the extension was updated or removed
  let was = null, wasAt = 0;
  const report = force => { const s = read(), now = Date.now(), drift = was ? Math.abs(s.pos - was.pos - (was.playing ? (now - wasAt) / 1000 : 0)) : 9;
    if (force || !was || s.playing !== was.playing || s.title !== was.title || Math.abs(s.dur - was.dur) > 1 || s.seek !== was.seek || drift > 1.5) { was = s; wasAt = now; if (force || s.title || s.playing) send({ to: 'deck', id, state: s }) } };

  const act = {
    hello() { },
    play() { const v = media(); if (v) { if (v.paused) v.play().catch(() => ask('play')?.done || click('play')) } else if (!read().playing) ask('play')?.done || click('play') },
    pause() { const v = media(); if (v) v.pause(); else if (read().playing) ask('pause')?.done || click('pause') },
    next() { ask('nexttrack')?.done || click('nexttrack') },
    prev() { const v = media(); if (v && v.currentTime > 4) { v.currentTime = 0; return } if (!(ask('previoustrack')?.done || click('previoustrack')) && v) v.currentTime = 0 },
    seek(by) { const v = media(), s = read(), to = Math.max(0, Math.min((s.dur || 1e9) - 1, s.pos + by)); if (v) v.currentTime = to; else ask('seekto', { seekTime: to }) } };
  chrome.runtime.onMessage.addListener(m => { if (m.id && m.id !== id) return; act[m.cmd]?.(m.by); report(true); if (m.cmd !== 'hello') for (const t of [250, 900]) setTimeout(() => report(true), t) });
  for (const e of ['play', 'pause', 'seeked', 'ended', 'loadedmetadata']) document.addEventListener(e, () => setTimeout(report, 30), true);
  const beat = setInterval(report, 1000);
})();
