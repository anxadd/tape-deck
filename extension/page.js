// Runs inside the music site. Sites hand the browser a set of controls for keyboard media keys
// (play, pause, next...). This keeps a copy of them so the deck can use the same ones.
(() => {
  if (window.__tapeDeckPage) return; window.__tapeDeckPage = true;
  const ms = navigator.mediaSession, H = {}; let pos = null; if (!ms) return;
  const set = ms.setActionHandler.bind(ms), setPos = ms.setPositionState?.bind(ms);
  ms.setActionHandler = (a, h) => { H[a] = h; return set(a, h) };
  if (setPos) ms.setPositionState = s => { pos = s && s.duration ? { ...s, at: Date.now() } : null; return setPos(s) };
  const tell = o => document.dispatchEvent(new CustomEvent('tapedeck-tell', { detail: JSON.stringify(o) }));
  document.addEventListener('tapedeck-ask', e => {
    const { action, extra } = JSON.parse(e.detail); let done = false;
    if (action && typeof H[action] === 'function') { try { H[action]({ action, ...extra }); done = true } catch { } }
    const m = ms.metadata, live = pos && ms.playbackState === 'playing' ? (Date.now() - pos.at) / 1000 * (pos.playbackRate || 1) : 0;
    tell({ done, state: ms.playbackState, title: m?.title || '', artist: m?.artist || '', dur: pos?.duration || 0, pos: pos ? Math.min(pos.duration, (pos.position || 0) + live) : 0, can: Object.keys(H).filter(k => typeof H[k] === 'function') });
  });
})();
