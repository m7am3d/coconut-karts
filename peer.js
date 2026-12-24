// The same live room as on claude.ai, for the game on any other address: two pages that type the same code talk to each other directly.
// A free public service (PeerJS) only introduces them. Only what the karts do is sent, never the camera picture.
const LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js', NAME = 'coconut-karts-v2-';
const load = () => window.Peer ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = LIB; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('no connection')); }; document.head.append(s); });

export async function meet(code) {
  await load();
  let peer = null, conn = null, host = true, mine = {}, theirs = null, n = 0, last = 0, over = false, tell = () => {}, broken = () => {}, timer = 0, bad = 0;
  const show = () => { if (!over) tell({ peers: [{ peer: host ? '1' : '2', sameTab: true, kind: 'viewer', presence: mine }, ...theirs ? [{ peer: host ? '2' : '1', sameTab: false, kind: 'viewer', presence: theirs }] : []] }); };
  const send = () => { if (conn?.open) conn.send(JSON.stringify([++n, mine])); };
  const gone = c => { if (c !== conn) return; conn = null; if (theirs) { theirs = {}; show(); theirs = null; } if (!host) again(); };
  const again = (asHost = true) => { if (over) return; clearTimeout(timer); const old = peer; peer = null; conn = null; old?.destroy(); timer = setTimeout(() => join(asHost), asHost ? 1500 : 0); };
  const wire = c => {
    conn = c; last = 0; c.on('open', () => { send(); });
    c.on('data', d => { if (c !== conn || typeof d !== 'string' || d.length > 4096) return; let m; try { m = JSON.parse(d); } catch { return; } if (!Array.isArray(m) || !(m[0] > last) || !m[1] || typeof m[1] !== 'object') return; last = m[0]; theirs = m[1]; show(); });
    c.on('close', () => gone(c)); c.on('error', () => gone(c));
  };
  function join(asHost) {                                      // the first page to take the code waits, the next one calls it
    const p = peer = asHost ? new window.Peer(NAME + code) : new window.Peer(); host = asHost;
    p.on('open', () => { if (p !== peer) return; bad = 0; show(); if (!host) { const c = p.connect(NAME + code, { serialization: 'raw' }); wire(c); setTimeout(() => { if (c === conn && !c.open) again(); }, 9000); } });
    p.on('connection', c => { if (p !== peer) return; if (conn?.open) { c.on('open', () => c.close()); return; } wire(c); });
    p.on('disconnected', () => { if (p === peer && !p.destroyed) setTimeout(() => { if (p === peer && p.disconnected && !p.destroyed) p.reconnect(); }, 2000); });
    p.on('error', e => { if (p !== peer || over) return; if (e.type === 'unavailable-id') return again(false); if (conn?.open) return; if (e.type !== 'peer-unavailable' && ++bad > 4) { over = true; p.destroy(); return broken(); } again(); });
  }
  join(true);
  return {
    presence(patch) { mine = { ...mine, ...patch }; for (const k in mine) if (mine[k] === null) delete mine[k]; send(); return Promise.resolve(); },
    onPeers(cb, err) { tell = cb; broken = err || broken; show(); return () => { over = true; clearTimeout(timer); const p = peer; setTimeout(() => p?.destroy(), 300); }; }
  };
}
