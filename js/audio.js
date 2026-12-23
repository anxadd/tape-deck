setTimeout(() => { const m = document.getElementById("msg"); if (m) m.textContent = "Still loading. If nothing shows up, this browser may have 3D graphics (WebGL) turned off." }, 15000);
// ---------- Sound: music chain, room effects, tape noise and every mechanical noise ----------
const Sound = (() => {
  let ac, master, music, input, up, dull, fade, bass, treble, buses = {}, noise, hiss, crackle, motor, wowGain;
  const S = { an: [], low: null, volume: .8, mode: 'clean', wear: 0, tone: { bass: 0, treble: 0 } };
  const G = v => { const g = ac.createGain(); g.gain.value = v; return g };
  const F = (type, f, q, gain) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q) n.Q.value = q; if (gain) n.gain.value = gain; return n };
  const chain = (...n) => n.reduce((a, b) => (a.connect(b), b));
  const loop = b => { const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.start(); return s };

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
    for (const m of ['clean', 'stadium', 'radio']) { buses[m] = G(m === S.mode ? 1 : 0); input.connect(buses[m]) }

    chain(buses.clean, F('highshelf', 9000, 0, -3), music);

    // Stadium: direct sound, echoes off the far stands, long tail
    chain(buses.stadium, G(.62), music);
    const len = Math.floor(ac.sampleRate * 3.8), ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < len; i++) { lp += .35 * (Math.random() * 2 - 1 - lp); d[i] = lp * Math.pow(1 - i / len, 2.6) } }
    const rv = ac.createConvolver(); rv.buffer = ir;
    const pre = ac.createDelay(1); pre.delayTime.value = .07;
    chain(buses.stadium, F('highpass', 180), pre, rv, G(.75), music);
    for (const [t, v, p] of [[.19, .3, -.8], [.31, .22, .8], [.47, .12, -.3]]) {
      const d = ac.createDelay(1); d.delayTime.value = t;
      const out = [buses.stadium, d, F('lowpass', 3200), G(v)];
      if (ac.createStereoPanner) { const s = ac.createStereoPanner(); s.pan.value = p; out.push(s) }
      chain(...out, music);
    }

    // Radio: one small speaker, narrow band, warm drive, slow drift
    const mono = G(1); mono.channelCount = 1; mono.channelCountMode = 'explicit';
    const sh = ac.createWaveShaper(), curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(2.2 * x) / Math.tanh(2.2) }
    sh.curve = curve; sh.oversample = '2x';
    const wob = ac.createDelay(.05); wob.delayTime.value = .012;
    const lfo = ac.createOscillator(); lfo.frequency.value = .9; lfo.start(); chain(lfo, G(.0016)).connect(wob.delayTime);
    chain(buses.radio, mono, F('highpass', 280, .8), F('highpass', 280, .8), F('peaking', 1600, 1, 6), sh, F('lowpass', 4000, .8), F('lowpass', 4000, .8), wob, G(.8), music);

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
  S.onWake = () => { if (ac) ac.onstatechange = () => { if (ac.state === 'suspended' || ac.state === 'interrupted') setTimeout(S.resume, 300) } };
  S.resume = () => { if (ac && ac.state !== 'running') ac.resume().catch(() => { }) };
  S.setVolume = v => { S.volume = v; if (ac) master.gain.setTargetAtTime(v * v * 1.25, ac.currentTime, .02) };
  S.setMode = m => { S.mode = m; if (ac) for (const k in buses) buses[k].gain.setTargetAtTime(k === m ? 1 : 0, ac.currentTime, .03) };
  S.setMotor = (on, playing) => {
    if (!ac) return; const t = ac.currentTime;
    motor.gain.setTargetAtTime(on ? .012 : 0, t, on ? .15 : .3);
    hiss.gain.setTargetAtTime(playing && S.mode !== 'radio' ? .004 + S.wear * .009 : 0, t, .06);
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
  S.setFade = v => { if (ac) fade.gain.setTargetAtTime(v, ac.currentTime, .3); S.fadeV = v };
  // Worn tape: more wow and flutter, duller top end, more hiss
  S.setWear = w => { S.wear = w; if (!ac) return; wowGain.gain.setTargetAtTime(1 + w * 5, ac.currentTime, .1); dull.frequency.setTargetAtTime(18000 * Math.pow(.32, w), ac.currentTime, .1) };

  // ---- FM radio: live streams faded against static by how close the needle is ----
  let fm = null; S.fmState = 'off';
  const fmLoad = direct => {
    const st = fm.st, tok = ++fm.tok, el = direct ? fm.b : fm.a; fm.direct = direct; fm.ready = false; S.fmState = 'tuning'; fm.a.removeAttribute('src'); fm.b.removeAttribute('src'); fm.a.load(); fm.b.load();
    const bad = () => { if (tok !== fm.tok) return; if (!direct) { st.direct = true; fmLoad(true) } else { fm.tok++; S.fmState = 'none'; fmMix() } };
    el.onplaying = () => { if (tok === fm.tok) { fm.ready = true; S.fmState = direct ? 'direct' : 'ok'; fmMix() } }; el.onerror = bad; el.onwaiting = null;
    el.src = st.u; const p = el.play(); if (p) p.catch(e => { if (e.name === 'NotAllowedError' && tok === fm.tok) S.fmState = 'tap' }); setTimeout(() => { if (!fm.ready) bad() }, 14000);
  };
  const fmMix = () => { if (!fm) return; const t = ac.currentTime, k = fm.on && fm.ready ? fm.k : 0; fm.g.gain.setTargetAtTime(fm.direct ? 0 : k * .8, t, .05); fm.b.volume = Math.min(1, k * S.volume * S.volume * (S.fadeV ?? 1)); fm.sg.gain.setTargetAtTime(fm.on ? .1 * (1 - k) + .0015 : 0, t, .05); fm.wg.gain.setTargetAtTime(fm.on && fm.near > .02 && fm.near < .9 ? .012 * fm.near : 0, t, .04) };
  S.fmPower = on => {
    if (!ac) return; if (!fm) { if (!on) return; const a = new Audio(), b = new Audio(); a.crossOrigin = 'anonymous'; a.preload = b.preload = 'none'; fm = { a, b, g: G(0), sg: G(0), wg: G(0), o: ac.createOscillator(), tok: 0, k: 0, near: 0, st: null };
      chain(ac.createMediaElementSource(a), fm.g, input); chain(loop(noise), F('bandpass', 1900, .35), fm.sg, input); fm.o.start(); chain(fm.o, fm.wg, input) }
    fm.on = on; if (!on) { fm.tok++; fm.st = null; fm.ready = false; fm.a.pause(); fm.b.pause(); fm.a.removeAttribute('src'); fm.b.removeAttribute('src'); S.fmState = 'off' } fmMix() };
  S.fmTune = (st, k, off) => { if (!fm || !fm.on) return; fm.k = k; fm.near = k; fm.o.frequency.setTargetAtTime(120 + Math.abs(off) * 9000, ac.currentTime, .03); if (st !== fm.st) { fm.st = st; if (st) fmLoad(!!st.direct); else { fm.tok++; fm.ready = false; fm.a.pause(); fm.b.pause(); S.fmState = 'static' } } fmMix() };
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
  const arm = (me, onend) => { me.src.onended = () => { if (cur !== me) return; if (me.next) { cur = me.next; arm(cur, onend); onend(true) } else { cur = null; onend(false) } } };
  // very long files are streamed from storage instead of being unpacked into memory
  const mkEl = (buf, pos, onend, ramp) => {
    const el = new Audio(), g = G(1), me = { el, g, pos, dur: buf.duration }; el.preservesPitch = false; el.src = buf.url; chain(ac.createMediaElementSource(el), g, dull);
    el.currentTime = pos; if (ramp) { el.playbackRate = .5; setTimeout(() => el.playbackRate = 1, 90) } el.play().catch(() => { }); el.onended = el.onerror = () => { if (cur === me) { cur = null; onend(false) } }; return me };
  S.start = (buf, pos, onend, seam) => { S.halt(); if (buf.url) cur = mkEl(buf, pos, onend, !seam); else { cur = mk(buf, pos, ac.currentTime + .01, !seam); arm(cur, onend) } };
  // line the next song up to begin on the exact sample where this one ends
  S.queue = buf => { if (!cur || cur.el || buf.url || cur.next) return; const end = cur.t + cur.dur - cur.pos + (cur.ramp ? .7 * RAMP : 0); if (end > ac.currentTime + .03) cur.next = mk(buf, 0, end, false) };
  S.unqueue = () => { if (cur?.next) { cur.next.src.stop(); cur.next = null } };
  S.pos = () => { if (!cur) return null; if (cur.el) return Math.max(cur.el.currentTime, cur.el.readyState ? 0 : cur.pos); const s = Math.max(0, ac.currentTime - cur.t); return Math.min(cur.dur, cur.pos + s - (cur.ramp ? .7 * RAMP * (1 - Math.exp(-s / RAMP)) : 0)) };
  S.halt = (coast = 0) => {
    if (!cur) return null;
    const p = S.pos(), { src, g, el, next } = cur, t = ac.currentTime; cur = null; if (next) next.src.stop();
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
  const burst = (d, f, q, amp, len) => {
    const t = ac.currentTime + .004 + d, s = ac.createBufferSource(), g = ac.createGain();
    s.buffer = noise; g.gain.setValueAtTime(amp, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
    chain(s, F('bandpass', f, q), g, master); s.start(t, Math.random()); s.stop(t + len);
  };
  const thump = (d, f, amp, len) => {
    const t = ac.currentTime + .004 + d, o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * .45, t + len);
    g.gain.setValueAtTime(amp, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
    chain(o, g, master); o.start(t); o.stop(t + len);
  };
  const ring = (d, f, amp, len) => {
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
    S.windStop(); if (!ac) return;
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
