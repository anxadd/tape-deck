// Post office between the deck's tab and the music tabs. Chrome puts this to sleep between messages, so the address book is stored.
let book = null;
const load = async () => book ||= (await chrome.storage.session.get('book')).book || { players: {}, decks: [] }, keep = () => chrome.storage.session.set({ book });
const tellDecks = async m => { for (const d of [...book.decks]) try { await chrome.tabs.sendMessage(d, m) } catch { book.decks = book.decks.filter(x => x !== d); keep() } };

chrome.runtime.onMessage.addListener((m, from) => { (async () => {
  await load(); const tab = from.tab?.id; if (tab == null) return;
  if (m.to === 'deck') { for (const k in book.players) if (book.players[k].tab === tab && k !== m.id) delete book.players[k]; book.players[m.id] = { tab, playing: m.state.playing, at: Date.now() }; keep(); await tellDecks({ id: m.id, state: m.state }) }
  if (m.to === 'player') {
    if (!book.decks.includes(tab)) { book.decks.push(tab); keep() }
    const all = Object.entries(book.players).sort((a, b) => b[1].playing - a[1].playing || b[1].at - a[1].at), id = m.id || all[0]?.[0], p = book.players[id]; if (!p) return tellDecks({ gone: m.id || 'none' });
    try { await chrome.tabs.sendMessage(p.tab, { id, cmd: m.cmd, by: m.by }) } catch { delete book.players[id]; keep(); tellDecks({ gone: id }) } }
})(); });
chrome.tabs.onRemoved.addListener(async t => { await load(); book.decks = book.decks.filter(d => d !== t); for (const k in book.players) if (book.players[k].tab === t) { delete book.players[k]; tellDecks({ gone: k }) } keep() });
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: 'https://anxadd.github.io/tape-deck/' }));
// work in tabs that were already open when the extension was added
chrome.runtime.onInstalled.addListener(async () => { for (const c of chrome.runtime.getManifest().content_scripts) for (const t of await chrome.tabs.query({ url: c.matches })) chrome.scripting.executeScript({ target: { tabId: t.id }, files: c.js, world: c.world || 'ISOLATED' }).catch(() => { }) });
