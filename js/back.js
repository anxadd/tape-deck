// The phone's back button and back swipe close what is open, one thing at a time, and only then leave the app.
// `open()` lists how to close each thing that is open right now, the top one last. `watch` is where opening and closing shows.
// Each open thing holds one step of the browser's history; a step whose thing was closed another way is walked over.
export function backButton(open, watch = []) {
  const steps = () => history.state?.back || 0; let busy = 0, timer = 0;
  const sync = () => {
    clearTimeout(timer); if (busy) return; const want = open().length; let have = steps();
    while (have < want) history.pushState({ back: ++have }, '');
    if (have > want) { busy = setTimeout(() => { busy = 0; sync(); }, 500); history.go(want - have); }
  };
  const soon = ms => { clearTimeout(timer); timer = setTimeout(sync, ms); };
  history.scrollRestoration = 'manual';
  addEventListener('popstate', () => { if (busy) { clearTimeout(busy); busy = 0; return soon(0); } for (const shut of open().slice(steps()).reverse()) shut(); soon(120); });
  const seen = new MutationObserver(() => soon(40)); for (const n of watch) if (n) seen.observe(n, { attributes: true, childList: true, attributeFilter: ['hidden', 'class', 'open', 'data-mode'] });
  soon(0); return () => soon(40);
}
