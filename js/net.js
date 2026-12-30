// Game codes. Devices connect directly to each other (WebRTC, via the PeerJS library).
// The host's device is the game; joined phones only receive the card being shown.
const PREFIX = 'ashlary-game-';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O, which read as 1 and 0

const newCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');

// Starts hosting. onStatus({state: 'opening' | 'open' | 'unavailable' | 'error', code})
export function hostGame({ onJoin, onStatus }) {
  const conns = new Set();
  let last = null;
  let peer = null;
  let closed = false;

  function open() {
    const code = newCode();
    onStatus({ state: 'opening' });
    peer = new window.Peer(PREFIX + code);
    peer.on('open', () => onStatus({ state: 'open', code }));
    peer.on('error', (e) => {
      if (closed) return;
      if (e.type === 'unavailable-id') { peer.destroy(); open(); } // someone else has this code: roll another
      else if (e.type !== 'peer-unavailable') onStatus({ state: 'error', detail: e.type });
    });
    peer.on('disconnected', () => { if (!closed) { try { peer.reconnect(); } catch { /* stays offline */ } } });
    peer.on('connection', (conn) => {
      conn.on('open', () => { conns.add(conn); if (last) conn.send(last); });
      conn.on('data', (m) => { if (m && m.t === 'join') onJoin(m); });
      conn.on('close', () => conns.delete(conn));
    });
  }

  if (!window.Peer) { onStatus({ state: 'unavailable' }); return { broadcast() {}, close() {} }; }
  open();
  return {
    broadcast(view) {
      last = { t: 'view', v: view };
      for (const c of conns) if (c.open) c.send(last);
    },
    close() { closed = true; peer?.destroy(); },
  };
}

// Joins a host by code. onStatus({state: 'joined' | 'notfound' | 'timeout' | 'closed' | 'unavailable' | 'error'})
export function joinGame(code, me, { onView, onStatus }) {
  if (!window.Peer) { onStatus({ state: 'unavailable' }); return { close() {} }; }
  const peer = new window.Peer();
  let done = false;
  const timer = setTimeout(() => { if (!done) onStatus({ state: 'timeout' }); }, 15000);
  const settle = (state) => { done = true; clearTimeout(timer); onStatus({ state }); };
  peer.on('open', () => {
    const conn = peer.connect(PREFIX + code, { reliable: true });
    conn.on('open', () => { conn.send({ t: 'join', ...me }); settle('joined'); });
    conn.on('data', (m) => { if (m && m.t === 'view' && m.v) onView(m.v); });
    conn.on('close', () => settle('closed'));
  });
  peer.on('error', (e) => settle(e.type === 'peer-unavailable' ? 'notfound' : 'error'));
  return { close() { done = true; clearTimeout(timer); peer.destroy(); } };
}
