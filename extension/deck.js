// Sits on the Tape Deck page and passes messages between it and the rest of the extension.
(() => {
  if (globalThis.__tapeDeckBridge) return; globalThis.__tapeDeckBridge = true;
  const toPage = m => window.postMessage({ tapeLink: 'ext', ...m }, location.origin), version = chrome.runtime.getManifest().version;
  window.addEventListener('message', e => { if (e.source !== window || e.data?.tapeLink !== 'deck') return; if (e.data.ping) return toPage({ here: version }); const { cmd, by, id } = e.data;
    try { chrome.runtime.sendMessage({ to: 'player', cmd, by, id })?.catch?.(() => { }) } catch { toPage({ lost: true }) } });
  chrome.runtime.onMessage.addListener(m => toPage(m));
  toPage({ here: version });
})();
