setTimeout(() => { const m = document.getElementById("msg"); if (m) m.textContent = "Still loading. If nothing shows up, this browser may have 3D graphics (WebGL) turned off." }, 15000);
// ---------- Sound: music chain, room effects, tape noise and every mechanical noise ----------
const Sound = (() => {
  let ac, master, music, input, up, dull, fade, bass, treble, buses = {}, noise, hiss, crackle, motor, wowGain;
  const S = { an: [], low: null, volume: .8, mode: 'clean', wear: 0, tone: { bass: 0, treble: 0 } };
  const G = v => { const g = ac.createGain(); g.gain.value = v; return g };
  const F = (type, f, q, gain) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q) n.Q.value = q; if (gain) n.gain.value = gain; return n };
  const chain = (...n) => n.reduce((a, b) => (a.connect(b), b));
  const loop = b => { const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.start(); return s };

  // the three acoustics, built on any audio context: the live one, or one that prints to a file
  const irs = {}, irFor = (c, rate) => { const len = Math.floor(rate * 3.8), d = irs[rate] ||= [0, 1].map(() => { const x = new Float32Array(len); let lp = 0; for (let i = 0; i < len; i++) { lp += .35 * (Math.random() * 2 - 1 - lp); x[i] = lp * Math.pow(1 - i / len, 2.6) } return x }), b = c.createBuffer(2, len, rate); d.forEach((x, i) => b.copyToChannel(x, i)); return b };
  // a living room: a handful of close reflections off table and walls, then a short soft tail
  const dens = {}, denFor = (c, rate) => { const len = Math.floor(rate * .8); if (!dens[rate]) { let seed = 11; const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }; /* always the same room */ const tail = () => { const x = new Float32Array(len); let lp = 0; for (let i = 0; i < len; i++) { lp += .3 * (rnd() * 2 - 1 - lp); const t = i / rate - .014; x[i] = t < 0 ? 0 : lp * Math.exp(-t / .12) * Math.min(1, t / .02) } return x }, mid = tail(); dens[rate] = [0, 1].map(ch => { const x = tail(); for (let i = 0; i < len; i++) x[i] = (mid[i] * .8 + x[i] * .6) * (ch ? .9 : 1); for (const [t, v] of [[19, .16], [27, -.13], [41, .1]]) x[Math.floor((t + ch * 1.7) * rate / 1000)] += v; return x }) } const b = c.createBuffer(2, len, rate); dens[rate].forEach((x, i) => b.copyToChannel(x, i)); return b };
  const makeRoom = (c, mode, inp, out, open) => {
    const G = v => { const g = c.createGain(); g.gain.value = v; return g }, F = (type, f, q, gain) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q) n.Q.value = q; if (gain) n.gain.value = gain; return n };
    if (mode === 'clean') chain(inp, F('highshelf', 9000, 0, -3), out);
    if (mode === 'stadium') { // direct sound, echoes off the far stands, long tail
      chain(inp, G(.62), out); const rv = c.createConvolver(), pre = c.createDelay(1); rv.buffer = irFor(c, c.sampleRate); pre.delayTime.value = .07; chain(inp, F('highpass', 180), pre, rv, G(.75), out);
      for (const [t, v, p] of [[.19, .3, -.8], [.31, .22, .8], [.47, .12, -.3]]) { const d = c.createDelay(1); d.delayTime.value = t; const l = [inp, d, F('lowpass', 3200), G(v)]; if (c.createStereoPanner) { const s = c.createStereoPanner(); s.pan.value = p; l.push(s) } chain(...l, out) } }
    if (mode === 'radio') { // one small speaker, narrow band, warm drive, slow drift
      const mono = G(1), sh = c.createWaveShaper(), curve = new Float32Array(1024), wob = c.createDelay(.05), lfo = c.createOscillator(); mono.channelCount = 1; mono.channelCountMode = 'explicit'; for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(2.2 * x) / Math.tanh(2.2) } sh.curve = curve; sh.oversample = '2x'; wob.delayTime.value = .012; lfo.frequency.value = .9; lfo.start(); chain(lfo, G(.0016)).connect(wob.delayTime);
      chain(inp, mono, F('highpass', 280, .8), F('highpass', 280, .8), F('peaking', 1600, 1, 6), sh, F('lowpass', 4000, .8), F('lowpass', 4000, .8), wob, G(.8), out) }
    if (mode === 'phone') { // the movie trick: the soundtrack turns out to be a phone playing across the room. `open` starts it as the full song, S.setMode then shrinks it
      const st = G(0), mono = G(1), sum = G(1), h1 = F('highpass', 560, .8), h2 = F('highpass', 560, .8), body = F('peaking', 1150, 1.1, 5), bite = F('peaking', 3300, 1.4, 1), pre = G(1.3), sh = c.createWaveShaper(), post = G(.62), far = F('lowpass', 4300, .5), dry = G(.2), wet = G(.5), rv = c.createConvolver(), curve = new Float32Array(2048), top = c.sampleRate / 2 - 200;
      mono.channelCount = 1; mono.channelCountMode = 'explicit'; sum.channelCount = 2; sum.channelCountMode = 'explicit'; for (let i = 0; i < 2048; i++) { const x = i / 1023.5 - 1; curve[i] = Math.tanh(1.8 * x) / Math.tanh(1.8) } sh.curve = curve; sh.oversample = '2x'; rv.buffer = denFor(c, c.sampleRate);
      const pan = c.createStereoPanner ? c.createStereoPanner() : G(1), hand = c.createOscillator(); hand.frequency.value = .17; hand.start(); chain(hand, G(140)).connect(far.detune); chain(hand, G(.012)).connect(dry.gain); // nobody holds a phone perfectly still
      inp.connect(st); inp.connect(mono); st.connect(sum); mono.connect(sum); chain(sum, h1, h2, body, bite, pre, sh, post, far, dry, pan, out); chain(far, rv, wet, out);
      // what each knob is as the full song, as the phone, and how fast it gets there and back
      const knobs = [[st.gain, 1, 0, .3, .3], [mono.gain, 0, 1, .3, .3], [h1.frequency, 10, 560, .42, .22], [h2.frequency, 10, 560, .42, .22], [body.gain, 0, 5, .4, .25], [bite.gain, 0, 1, .4, .25], [pre.gain, .2, 1.3, .4, .1], [post.gain, 2.63, .62, .13, .32], [far.frequency, top, 4300, .4, .2], [dry.gain, 1, .2, .4, .25], [wet.gain, 0, .5, .4, .25]]; if (pan.pan) knobs.push([pan.pan, 0, -.45, .5, .3]);
      if (open) for (const [p, v] of knobs) p.value = v; return knobs } };

  S.init = () => {
    if (ac) return;
    ac = S.ac = new (window.AudioContext || window.webkitAudioContext)();
    master = G(S.volume);
    chain(master, ac.createDynamicsCompressor(), ac.destination);
    music = G(1); bass = F('lowshelf', 160, 0, S.tone.bass * 11 || .001); treble = F('highshelf', 4200, 0, S.tone.treble * 11 || .001); fade = G(1); chain(music, bass, treble, fade, master);
    up = G(1); const split = ac.createChannelSplitter(2); up.channelCount = 2; up.channelCountMode = 'explicit';
    chain(music, up, split);
    for (let i = 0; i < 2; i++) { S.an[i] = ac.createAnalyser(); S.an[i].fftSize = 1024; S.an[i].smoothingTimeConstant = .6; split.connect(S.an[i], i) }
    S.low = ac.createAnalyser(); S.low.fftSize = 256; chain(music, F('lowpass', 130), S.low);
    input = G(1); dull = F('lowpass', 18000, .5); dull.connect(input);
    for (const m of ['clean', 'stadium', 'radio', 'phone']) { buses[m] = G(m === S.mode ? 1 : 0); input.connect(buses[m]) }

    for (const m in buses) { const k = makeRoom(ac, m, buses[m], music, S.mode !== 'phone'); if (k) shrink = k }

    const mk = (sec, fn) => { const b = ac.createBuffer(1, ac.sampleRate * sec, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = fn(i); return b };
    noise = mk(2, () => Math.random() * 2 - 1);
    hiss = G(0); chain(loop(noise), F('highpass', 3500), hiss, master);
    crackle = G(0); chain(loop(mk(4, () => (Math.random() * 2 - 1) * .012 + (Math.random() < .00012 ? (Math.random() - .5) * .7 : 0))), F('bandpass', 2200, .6), crackle, music);
    // Motor: soft hum plus bearing rustle, runs whenever the capstan turns
    motor = G(0); const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = 100; o.start();
    chain(o, G(.5), motor); chain(loop(noise), F('bandpass', 420, 1.2), G(.5), motor); motor.connect(master);
    // Wow and flutter, applied to playback speed
    wowGain = G(1);
    for (const [f, d] of [[.55, .0014], [7.3, .0005]]) { const w = ac.createOscillator(); w.frequency.value = f; w.start(); chain(w, G(d), wowGain) }
  };
  S.bus = () => music;
  S.onWake = () => { if (ac) ac.onstatechange = () => { if (!S.pocket && (ac.state === 'suspended' || ac.state === 'interrupted')) setTimeout(S.resume, 300) } };
  S.resume = () => { if (ac && !S.pocket && ac.state !== 'running') ac.resume().catch(() => { }) };
  S.setVolume = v => { S.volume = v; if (ac) master.gain.setTargetAtTime(v * v * 1.25, ac.currentTime, .02) };
  let shrink = []; // the phone's knobs, live
  S.setMode = m => { const was = S.mode; S.mode = m; if (!ac || m === was) return; const t = ac.currentTime, to = m === 'phone', from = was === 'phone', go = (p, v, at, tc) => p.setTargetAtTime(v, at, tc);
    for (const k in buses) buses[k].gain.cancelScheduledValues(t); if (to || from) for (const [p] of shrink) p.cancelScheduledValues(t);
    if (to) { const soft = was === 'clean' ? .025 : .22; for (const k in buses) go(buses[k].gain, +(k === m), t, soft); for (const [p, , v, tc] of shrink) go(p, v, t + .06, tc) } // full song, then it shrinks into the phone
    else if (from) { for (const [p, v, , , tc] of shrink) go(p, v, t, tc); const at = m === 'clean' ? t + .75 : t + .1, tc = m === 'clean' ? .05 : .22; for (const k in buses) if (k === m || k === was) go(buses[k].gain, +(k === m), at, tc); else go(buses[k].gain, 0, t, .03) } // and swells back out of it
    else for (const k in buses) go(buses[k].gain, +(k === m), t, .03) };
  S.setMotor = (on, playing) => {
    if (!ac) return; const t = ac.currentTime;
    motor.gain.setTargetAtTime(on ? .012 : 0, t, on ? .15 : .3);
    hiss.gain.setTargetAtTime(playing && S.mode !== 'radio' && S.mode !== 'phone' ? .004 + S.wear * .009 : 0, t, .06);
    crackle.gain.setTargetAtTime(playing && S.mode === 'radio' ? 1 : 0, t, .06);
  };

  // Mains hum: swells as the transformer wakes, then settles to almost nothing
  S.setPower = on => {
    if (!ac) return; const t = ac.currentTime;
    if (!S.hum) { S.hum = G(0); for (const [f, v] of [[50, .5], [100, .5], [150, .16], [300, .05]]) { const o = ac.createOscillator(); o.frequency.value = f; o.start(); chain(o, G(v), S.hum) } S.hum.connect(master) }
    const g = S.hum.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    if (on) { thump(.02, 62, .7, .35); g.linearRampToValueAtTime(.07, t + .5); g.linearRampToValueAtTime(.05, t + 2.4); g.setTargetAtTime(.0035, t + 2.4, 1.1) } else { g.setTargetAtTime(0, t, .18); ring(.02, 74, .12, .5) }
  };

  S.setTone = (k, v) => { S.tone[k] = v; if (ac) (k === 'bass' ? bass : treble).gain.setTargetAtTime(v * 11, ac.currentTime, .03) };
  S.setFade = v => { if (ac) fade.gain.setTargetAtTime(v, ac.currentTime, .3); S.fadeV = v; if (cur?.plain) plainVol() };
  // Worn tape: more wow and flutter, duller top end, more hiss
  S.setWear = w => { S.wear = w; if (!ac) return; wowGain.gain.setTargetAtTime(1 + w * 5, ac.currentTime, .1); dull.frequency.setTargetAtTime(18000 * Math.pow(.32, w), ac.currentTime, .1) };

  // ---- FM radio: live streams faded against static by how close the needle is ----
  let fm = null; S.fmState = 'off';
  const fmLoad = direct => {
    const st = fm.st, tok = ++fm.tok, el = direct ? fm.b : fm.a; fm.direct = direct; fm.ready = false; S.fmState = 'tuning'; fm.a.removeAttribute('src'); fm.b.removeAttribute('src'); fm.a.load(); fm.b.load();
    const bad = () => { if (tok !== fm.tok) return; if (fm.ready || fm.tries) { fm.ready = false; if ((fm.tries = (fm.tries || 0) + 1) < 7) { S.fmState = 'tuning'; fmMix(); setTimeout(() => { if (tok === fm.tok) fmLoad(direct) }, 1200 * fm.tries); return } } if (!direct) { st.direct = true; st.guess = true; fmLoad(true) } else { if (st.guess) st.direct = st.guess = false; fm.tok++; S.fmState = 'none'; fmMix() } }; // a network blip is not a missing CORS header: try the full sound path again next time
    el.onplaying = () => { if (tok === fm.tok) { fm.ready = true; fm.good = true; fm.wAt = Date.now(); if (direct) st.guess = false; setTimeout(() => { if (tok === fm.tok && fm.ready) fm.tries = 0 }, 8000); S.fmState = direct ? 'direct' : 'ok'; fmMix() } }; el.onerror = el.onended = bad;
    el.src = st.u; const p = el.play(); if (p) p.catch(e => { if (e.name === 'NotAllowedError' && tok === fm.tok) S.fmState = 'tap' }); setTimeout(() => { if (!fm.ready) bad() }, 14000);
  };
  const fmMix = () => { if (!fm) return; const t = ac.currentTime, k = fm.on && fm.ready ? fm.k : 0; fm.g.gain.setTargetAtTime(fm.direct ? 0 : k * .8, t, .05); fm.b.volume = Math.min(1, k * S.volume * S.volume * (S.fadeV ?? 1)); fm.sg.gain.setTargetAtTime(fm.on ? .1 * (1 - k) + .0015 : 0, t, .05); fm.wg.gain.setTargetAtTime(fm.on && fm.near > .02 && fm.near < .9 ? .012 * fm.near : 0, t, .04) };
  S.fmPower = on => {
    if (!ac) return; if (!fm) { if (!on) return; const a = new Audio(), b = new Audio(); a.crossOrigin = 'anonymous'; a.preload = b.preload = 'none'; fm = { a, b, g: G(0), sg: G(0), wg: G(0), o: ac.createOscillator(), tok: 0, k: 0, near: 0, st: null };
      chain(ac.createMediaElementSource(a), fm.g, input); chain(loop(noise), F('bandpass', 1900, .35), fm.sg, input); fm.o.start(); chain(fm.o, fm.wg, input) }
    fm.on = on; if (!on) { fm.tok++; fm.st = null; fm.ready = false; fm.a.pause(); fm.b.pause(); fm.a.removeAttribute('src'); fm.b.removeAttribute('src'); S.fmState = 'off' } else if (S.fmState === 'off') S.fmState = 'static'; fmMix() }; // switched on between stations: say so, the display asks you to turn the dial
  S.fmTune = (st, k, off) => { if (!fm || !fm.on) return; fm.k = k; fm.near = k; fm.o.frequency.setTargetAtTime(120 + Math.abs(off) * 9000, ac.currentTime, .03); if (st !== fm.st) { fm.st = st; fm.tries = 0; if (st) fmLoad(!!st.direct || !!fm.pocket); else { fm.tok++; fm.ready = false; fm.a.pause(); fm.b.pause(); S.fmState = 'static' } } fmMix() };
  S.fmRetry = () => { if (fm?.on && fm.st && S.fmState === 'none') { fm.tries = 0; fmLoad(!!fm.st.direct || !!fm.pocket) } };
  S.fmDrop = () => (fm.direct ? fm.b : fm.a).onerror?.();
  // a stream that freezes without an error (the phone lost its signal): treat it as dropped after ten quiet seconds, so it tunes again
  S.fmWatch = () => { if (!fm?.on || !fm.ready || !fm.direct && ac.state !== 'running') { if (fm) fm.wAt = Date.now(); return } const t = (fm.direct ? fm.b : fm.a).currentTime; if (t !== fm.wt) { fm.wt = t; fm.wAt = Date.now() } else if (Date.now() - fm.wAt > 10000) { fm.wAt = Date.now(); S.fmDrop() } };
  S.fmPlain = () => !fm?.on || !fm.st || fm.direct;
  // swap between the effects path and the plain one without a gap: the new one joins before the old one leaves
  S.fmPocket = on => { if (!fm) return; fm.pocket = on; if (!fm.on || !fm.st || !fm.ready || fm.direct === on || !on && fm.st.direct) return; const st = fm.st, to = on ? fm.b : fm.a, from = on ? fm.a : fm.b, tok = ++fm.tok; const back = () => { if (tok === fm.tok) { fm.tries = 1; fm.ready = false; fmLoad(on || !!st.direct) } }; from.onerror = from.onended = null; to.volume = on ? 0 : 1; to.onerror = to.onended = back; to.onplaying = () => { if (tok !== fm.tok) return; fm.direct = on; S.fmState = on ? S.fmState : 'ok'; fmMix(); from.pause(); from.removeAttribute('src'); from.load() }; to.src = st.u; to.play().catch(() => { }) };
  S.fmMix = () => fmMix(); S.fmUnlock = () => { if (fm && fm.on && fm.st && S.fmState === 'tap') fmLoad(fm.direct) };

  // ---- recording from the microphone ----
  let rec = null;
  S.recOpen = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
  S.recStart = stream => {
    const src = ac.createMediaStreamSource(stream), g = G(1.3), out = ac.createMediaStreamDestination(), lim = ac.createDynamicsCompressor(); chain(src, F('highpass', 60), g, lim, out); lim.connect(up); // meters follow the voice, speakers stay silent
    const m = new MediaRecorder(out.stream), chunks = []; m.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }; m.start(500); rec = { m, chunks, lim, stream, src };
  };
  S.recPause = p => { if (rec && rec.m.state !== 'inactive') { if (p && rec.m.state === 'recording') rec.m.pause(); if (!p && rec.m.state === 'paused') rec.m.resume() } };
  S.recStop = () => new Promise(r => { const c = rec; rec = null; if (!c) return r(null); c.m.onstop = () => { c.lim.disconnect(); c.src.disconnect(); c.stream.getTracks().forEach(t => t.stop()); r(new Blob(c.chunks, { type: c.m.mimeType || 'audio/webm' })) }; if (c.m.state === 'inactive') c.m.onstop(); else c.m.stop() });

  // ---- playback: speed runs up through the pinch roller, sags when power is cut ----
  const RAMP = .055;
  let cur = null;
  const mk = (buf, pos, t, ramp) => { // one take on the tape, in memory
    const src = ac.createBufferSource(), g = G(1); src.buffer = buf; if (ramp) { src.playbackRate.setValueAtTime(.3, t); src.playbackRate.setTargetAtTime(1, t, RAMP) }
    wowGain.connect(src.playbackRate); chain(src, g, dull); src.start(t, pos); return { src, g, t, pos, dur: buf.duration, ramp } };
  const arm = (me, onend) => { me.src.onended = () => { if (cur !== me) return; if (me.next) { cur = me.next; cur.onend = onend; arm(cur, onend); onend(true) } else { cur = null; onend(false) } } };
  // very long files are streamed from storage instead of being unpacked into memory
  const mkEl = (buf, pos, onend, ramp) => {
    const el = new Audio(), g = G(1), me = { el, g, pos, dur: buf.duration }; el.preservesPitch = false; el.src = buf.url; chain(ac.createMediaElementSource(el), g, dull);
    el.currentTime = pos; if (ramp) { el.playbackRate = .5; setTimeout(() => el.playbackRate = 1, 90) } el.play().catch(() => { }); el.onended = el.onerror = () => { if (cur === me) { cur = null; onend(false) } }; return me };
  // ---- in your pocket: with the app out of sight, a plain audio player takes over. Phones keep those running; an effects engine they do not.
  const fileOf = buf => buf.print || buf.file || null, plainVol = () => { const f = S.fadeV ?? 1; S.carrier.volume = Math.min(1, cur.printed ? f : S.volume * S.volume * 1.25 * f) };
  const plain = (buf, pos, onend) => { const el = S.carrier, blob = fileOf(buf), me = { el, plain: true, buf, onend, pos, dur: buf.duration, printed: blob === buf.print, url: URL.createObjectURL(blob) };
    el.loop = false; el.src = me.url; el.currentTime = pos; el.onended = el.onerror = () => { if (cur === me) { plainOff(me); cur = null; onend(false) } }; el.ontimeupdate = () => S.onTick?.(); return me };
  const plainOff = me => { const el = me.el; el.onended = el.onerror = el.ontimeupdate = null; URL.revokeObjectURL(me.url) };
  S.silence = () => { const el = S.carrier; if (el.src !== S.silent) { el.src = S.silent; el.loop = true; el.volume = 1 } };
  S.canPocket = () => !cur || cur.plain || !!fileOf(cur.buf); S.printed = () => !cur || !!cur.plain || !!cur.buf.print; S.isPlain = () => !!cur?.plain;
  // hand over: the plain player starts first, the effects engine lets go only once it is really playing
  S.toPocket = async () => { if (S.pocket || !ac) return true; const old = cur; if (!old) { S.pocket = true; return true } if (!fileOf(old.buf)) return false;
    const me = plain(old.buf, Math.min(old.dur, S.pos() + .05), old.onend); me.el.volume = 0;
    try { await me.el.play() } catch { plainOff(me); S.silence(); return false }
    if (cur !== old) { me.el.pause(); plainOff(me); S.silence(); return false } if (Math.abs(me.el.currentTime - S.pos()) > .12) me.el.currentTime = S.pos() + .03; S.halt(); cur = me; plainVol(); S.pocket = true; return true };
  S.rest = () => { if (S.pocket && ac.state === 'running') ac.suspend().catch(() => { }) }; // the engine sleeps, which saves battery
  S.fromPocket = async () => { if (!S.pocket && !cur?.plain) return; S.pocket = false; try { await Promise.race([ac.resume(), new Promise(r => setTimeout(r, 1500))]) } catch { }
    if (ac.state !== 'running' || document.hidden) { if (cur?.plain || document.hidden) S.pocket = document.hidden; return } // not back yet: the plain player simply carries on
    if (cur?.plain) { const me = cur, p = me.el.currentTime, { buf, onend } = me; cur = null; if (buf.url) cur = mkEl(buf, p, onend, false); else { cur = mk(buf, p, ac.currentTime + .01, false); arm(cur, onend) } cur.buf = buf; cur.onend = onend; me.el.pause(); plainOff(me) } S.silence() };
  S.swapBuf = buf => { if (cur) cur.buf = buf };
  // after a phone call or another app took the sound: whatever should be playing starts again
  S.kick = () => { S.resume(); if (cur?.plain && cur.el.paused) cur.el.play().catch(() => { }); if (fm?.on && fm.ready) { const el = fm.direct ? fm.b : fm.a; if (el.paused) el.play().catch(() => { }) } };
  // print a song with the current acoustics, tone and volume into an ordinary sound file, ready for the plain player
  const wavJob = `onmessage=e=>{const [L,R,sr]=e.data,n=L.length,d=new DataView(new ArrayBuffer(44+n*4)),w=(o,s)=>{for(let i=0;i<s.length;i++)d.setUint8(o+i,s.charCodeAt(i))};w(0,'RIFF');d.setUint32(4,36+n*4,true);w(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,2,true);d.setUint32(24,sr,true);d.setUint32(28,sr*4,true);d.setUint16(32,4,true);d.setUint16(34,16,true);w(36,'data');d.setUint32(40,n*4,true);const p=new Int16Array(d.buffer,44);for(let i=0;i<n;i++){const a=L[i],b=R[i];p[i*2]=a>1?32767:a<-1?-32768:a*32767;p[i*2+1]=b>1?32767:b<-1?-32768:b*32767}postMessage(new Blob([d.buffer],{type:'audio/wav'}))}`;
  let wavW = null, busy = Promise.resolve(); const toWav = b => new Promise((r, j) => { wavW ||= new Worker(URL.createObjectURL(new Blob([wavJob], { type: 'text/javascript' }))); wavW.onmessage = e => r(e.data); wavW.onerror = j; const L = b.getChannelData(0).slice(), R = b.getChannelData(b.numberOfChannels > 1 ? 1 : 0).slice(); wavW.postMessage([L, R, b.sampleRate], [L.buffer, R.buffer]) });
  S.look = () => [S.mode, S.tone.bass.toFixed(2), S.tone.treble.toFixed(2), S.volume.toFixed(2)].join();
  S.prepare = buf => { const look = S.look(); if (!buf || buf.look === look || buf.duration > 600) return; buf.look = look; busy = busy.then(async () => { if (buf.look !== look) return;
    const src = buf.getChannelData ? buf : await S.decode(buf.file), c = new OfflineAudioContext(2, src.length, src.sampleRate), G = v => { const g = c.createGain(); g.gain.value = v; return g }, shelf = (type, f, v) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.gain.value = v * 11; return n };
    const s = c.createBufferSource(), inp = G(1), sum = G(1); s.buffer = src; s.connect(inp); makeRoom(c, S.mode, inp, sum); chain(sum, shelf('lowshelf', 160, S.tone.bass), shelf('highshelf', 4200, S.tone.treble), G(S.volume * S.volume * 1.25), c.createDynamicsCompressor(), c.destination); s.start(); const out = await c.startRendering(); if (buf.look === look) buf.print = await toWav(out) }).catch(() => { buf.look = 'x' }) };

  S.start = (buf, pos, onend, seam) => { S.halt(); if (S.pocket && fileOf(buf)) { const me = cur = plain(buf, pos, onend); plainVol(); me.el.play().catch(() => { if (cur === me) S.onBlocked?.() }); return } if (S.pocket) ac.resume().catch(() => { }); S.live(buf, pos, onend, seam); cur.buf = buf; cur.onend = onend };
  S.live = (buf, pos, onend, seam) => { if (buf.url) cur = mkEl(buf, pos, onend, !seam); else { cur = mk(buf, pos, ac.currentTime + .01, !seam); arm(cur, onend) } };
  // line the next song up to begin on the exact sample where this one ends
  S.queue = buf => { if (!cur || S.pocket || cur.el || buf.url || cur.next) return; const end = cur.t + cur.dur - cur.pos + (cur.ramp ? .7 * RAMP : 0); if (end > ac.currentTime + .03) { cur.next = mk(buf, 0, end, false); cur.next.buf = buf } };
  S.unqueue = () => { if (cur?.next) { cur.next.src.stop(); cur.next = null } };
  S.pos = () => { if (!cur) return null; if (cur.el) return Math.max(cur.el.currentTime, cur.el.readyState ? 0 : cur.pos); const s = Math.max(0, ac.currentTime - cur.t); return Math.min(cur.dur, cur.pos + s - (cur.ramp ? .7 * RAMP * (1 - Math.exp(-s / RAMP)) : 0)) };
  S.halt = (coast = 0) => {
    if (!cur) return null;
    const p = S.pos(), { src, g, el, next } = cur, t = ac.currentTime; cur = null; if (next) next.src.stop(); if (el === S.carrier) { el.pause(); el.onended = el.onerror = el.ontimeupdate = null; return p }
    if (el) { el.onended = el.onerror = null; g.gain.setTargetAtTime(0, t, coast ? coast * .8 : .03); el.playbackRate = .5; setTimeout(() => { el.pause(); el.removeAttribute('src'); el.load(); g.disconnect() }, coast ? coast * 4000 : 160); return p + coast }
    src.onended = null; src.playbackRate.cancelScheduledValues(t);
    if (coast) { src.playbackRate.setTargetAtTime(.02, t, coast); g.gain.setTargetAtTime(0, t + coast * 1.6, coast * .6); src.stop(t + coast * 5) }
    else { src.playbackRate.setTargetAtTime(.3, t, .03); g.gain.setTargetAtTime(0, t + .02, .02); src.stop(t + .16) }
    return p + coast;
  };
  // tape has no use for anything above 16 kHz, and unpacking at that rate saves a third of the memory
  S.decode = async blob => new OfflineAudioContext(2, 1, 32000).decodeAudioData(await blob.arrayBuffer());

  // ---- line in: the sound of another browser tab, through the deck ----
  let line = null;
  S.lineOpen = async onend => {
    const o = { video: { width: { max: 320 }, frameRate: { max: 2 } }, audio: { suppressLocalAudioPlayback: true, echoCancellation: false, noiseSuppression: false, autoGainControl: false }, selfBrowserSurface: 'exclude', systemAudio: 'exclude', surfaceSwitching: 'include', monitorTypeSurfaces: 'exclude' };
    try { if (window.CaptureController) { o.controller = new CaptureController(); o.controller.setFocusBehavior('no-focus-change') } } catch { }
    const stream = await navigator.mediaDevices.getDisplayMedia(o); if (!stream.getAudioTracks().length) { stream.getTracks().forEach(t => t.stop()); return false }
    S.lineClose(); const src = ac.createMediaStreamSource(new MediaStream(stream.getAudioTracks())), g = G(.9); chain(src, g, input); const me = line = { stream, g }; const v = stream.getVideoTracks()[0]; if (v) v.oncapturehandlechange = () => { if (line === me) S.onLineTab?.() }; stream.getAudioTracks()[0].onended = () => { if (line === me) { S.lineClose(); onend() } }; return true };
  S.lineTab = () => { const h = line?.stream.getVideoTracks()[0]?.getCaptureHandle?.()?.handle; return h?.startsWith('tapedeck:') ? h : null }; // which tab it is, when the companion extension is there
  S.lineClose = () => { if (!line) return; line.g.disconnect(); line.stream.getTracks().forEach(t => { t.onended = null; t.stop() }); line = null };

  // ---- mechanical noises ----
  const burst = (d, f, q, amp, len) => { if (S.pocket) return;
    const t = ac.currentTime + .004 + d, s = ac.createBufferSource(), g = ac.createGain();
    s.buffer = noise; g.gain.setValueAtTime(amp, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
    chain(s, F('bandpass', f, q), g, master); s.start(t, Math.random()); s.stop(t + len);
  };
  const thump = (d, f, amp, len) => { if (S.pocket) return;
    const t = ac.currentTime + .004 + d, o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * .45, t + len);
    g.gain.setValueAtTime(amp, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
    chain(o, g, master); o.start(t); o.stop(t + len);
  };
  const ring = (d, f, amp, len) => { if (S.pocket) return;
    const t = ac.currentTime + .004 + d, o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = f; g.gain.setValueAtTime(amp, t); g.gain.exponentialRampToValueAtTime(.0005, t + len);
    chain(o, g, master); o.start(t); o.stop(t + len);
  };
  const click = (d, a = 1) => { burst(d, 3200, 2, .5 * a, .025); burst(d, 900, 3, .6 * a, .05); thump(d, 140, .45 * a, .07) };
  const FX = {
    play() { click(0); ring(0, 1870, .03, .12); click(.09, .8); burst(.1, 300, 1, .25, .25) },
    rec() { click(0, .9); click(.06, .7); thump(.02, 120, .5, .1) },
    stop() { thump(0, 110, .8, .12); burst(0, 700, 1.5, .8, .08); click(.07, .5) },
    pause() { click(0, .6); burst(.03, 5000, 4, .25, .03) },
    rew() { click(0, .8); burst(.05, 1500, 2, .3, .08) },
    ff() { click(0, .85); burst(.05, 1800, 2, .3, .08) },
    release() { burst(0, 1300, 2, .5, .04); thump(.01, 170, .5, .07); ring(0, 2300, .02, .09) },
    eject() { click(0); burst(.05, 600, 2, .5, .1) },
    doorOpen() { burst(0, 2600, 3, .3, .04); burst(.05, 380, 1, .2, .7); thump(.62, 80, .3, .12) },
    doorClose() { thump(0, 95, .8, .13); burst(0, 1900, 3, .6, .05); ring(0, 1250, .03, .15) },
    slideOut() { burst(0, 2400, .8, .22, .22) },
    seat() { for (const d of [0, .045, .1]) burst(d, 2600 - d * 9000, 4, .35, .03); thump(.1, 160, .4, .07) },
    rack() { burst(0, 1700, 1, .3, .12); thump(.1, 130, .4, .07) },
    power() { burst(0, 2100, 4, .8, .03); ring(0, 3100, .05, .08); thump(.004, 210, .5, .05) },
    button() { burst(0, 2500, 3, .4, .03); thump(.01, 190, .3, .05) },
    reset() { click(0, .5); for (let i = 1; i < 9; i++) burst(i * .035, 3600, 5, .16, .015) },
    strike(v) { burst(0, 5200, 3, .1 * v, .02); ring(0, 100, .05 * v, .09); burst(.01, 1900, 6, .05 * v, .05) },
    flip() { burst(0, 1500, 1, .15, .25); burst(.28, 2100, 3, .2, .05) },
    chew() { for (let i = 0; i < 16; i++) burst(i * .055 + Math.random() * .03, 700 + Math.random() * 2600, 3, .25 + Math.random() * .3, .05); thump(.15, 90, .6, .3); thump(.55, 70, .5, .3) },
    ratchet() { burst(0, 2300, 5, .3, .018); burst(.012, 900, 4, .2, .02) },
    deny() { thump(0, 130, .5, .06); burst(0, 1100, 3, .4, .04) },
    detent() { burst(0, 4200, 6, .1, .012) },
  };
  S.fx = (k, v) => { if (ac) FX[k](v) };

  let wind = null;
  S.wind = dir => {
    S.windStop(); if (!ac || S.pocket) return;
    const t = ac.currentTime, o = ac.createOscillator(), l = ac.createOscillator(), n = ac.createBufferSource(), g = G(0);
    o.type = 'sawtooth'; o.frequency.setValueAtTime(70, t); o.frequency.setTargetAtTime(dir < 0 ? 430 : 370, t, .4);
    l.frequency.setValueAtTime(4, t); l.frequency.setTargetAtTime(17, t, .4); chain(l, G(25)).connect(o.frequency);
    n.buffer = noise; n.loop = true;
    g.gain.setTargetAtTime(.26, t, .12);
    chain(o, G(.1), g); chain(n, F('bandpass', dir < 0 ? 2900 : 2400, 1.4), g); g.connect(master);
    o.start(); l.start(); n.start(); wind = { g, o, all: [o, l, n] };
  };
  S.windStop = () => {
    if (!wind) return; const t = ac.currentTime;
    wind.o.frequency.cancelScheduledValues(t); wind.o.frequency.setTargetAtTime(60, t, .1); wind.g.gain.cancelScheduledValues(t); wind.g.gain.setTargetAtTime(0, t, .07);
    wind.all.forEach(x => x.stop(t + .5)); wind = null;
  };

  // ---- original tunes, composed in a worker so nothing stutters ----
  const compose = `onmessage=e=>{const [id,T]=e.data,sr=32000,beat=60/T.bpm,N=Math.floor(sr*beat*32),L=new Float32Array(N),R=new Float32Array(N),TAU=2*Math.PI;
    const hz=m=>440*Math.pow(2,(m+T.key-69)/12);
    const add=(t,len,fn,pan=0)=>{const a=Math.floor(t*sr),e=Math.min(N,a+Math.floor(len*sr));for(let i=a;i<e;i++){const v=fn((i-a)/sr,len);L[i]+=v*(1-pan);R[i]+=v*(1+pan)}};
    const tone=(m,amp,dk)=>{const f=hz(m)*TAU;return(t,len)=>(Math.sin(f*t)+.3*Math.sin(2*f*t)+.12*Math.sin(3*f*t))*amp*Math.min(1,t*120)*Math.exp(-t*dk)*Math.min(1,(len-t)*40)};
    for(let bar=0;bar<8;bar++){const c=T.chords[bar%4],t0=bar*4*beat;
      for(const m of c)add(t0,beat*4,tone(m,.035,.5),m%2?.3:-.3);
      for(let k=0;k<4;k++){const t=t0+k*beat;add(t,beat*.9,tone(c[0]-24,.17,2.5));
        if(k%2===0)add(t,.25,x=>Math.sin(TAU*(48*x+3*(1-Math.exp(-x*30))))*.4*T.drums*Math.exp(-x*14));
        else add(t,.18,x=>(Math.random()*2-1)*.14*T.drums*Math.exp(-x*22));
        for(const o of[0,.5])add(t+o*beat,.05,x=>(Math.random()*2-1)*.045*T.drums*Math.exp(-x*90),.4)}}
    T.mel.forEach((m,i)=>{if(m)add(i*beat,beat*1.3,tone(m,.085,T.decay),.15)});
    // three passes make a longer side; the last one fades
    const P=3,A=new Float32Array(N*P),B=new Float32Array(N*P);for(let p=0;p<P;p++){A.set(L,p*N);B.set(R,p*N)}
    const f=sr*6;for(let i=0;i<f;i++){const v=i/f;A[N*P-1-i]*=v;B[N*P-1-i]*=v}
    postMessage([id,A,B],[A.buffer,B.buffer])}`;
  let worker = null; const waiting = {};
  // compose(id, song, done): hands back a finished stereo buffer
  S.compose = (id, song, done) => { if (waiting[id]) return; waiting[id] = done; if (!worker) { worker = new Worker(URL.createObjectURL(new Blob([compose], { type: 'text/javascript' }))); worker.onmessage = e => { const [k, L, R] = e.data, b = ac.createBuffer(2, L.length, 32000); b.copyToChannel(L, 0); b.copyToChannel(R, 1); const f = waiting[k]; delete waiting[k]; f(b) } } worker.postMessage([id, song]) };
  return S;
})();
