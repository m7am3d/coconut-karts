// Two Macs, one race. Finds the other page that is waiting, keeps the two clocks in step and passes messages through the page's live room.
// Nothing is stored. What arrives comes from another page, so every value is checked before use.
import { meet } from './peer.js';
export const num = (v, a = -1e9, b = 1e9) => typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : 0;
const GRACE = 5000; // a short network gap is normal, so wait this long before giving up on the other Mac

export class Link {
  constructor() { this.on = false; this.mate = null; this.id = ''; this.host = false; this.fail = false; this.onMeet = this.onLeft = this.onData = () => {}; }
  async open(hello, code) {
    this.on = true; this.fail = false; this.mate = null; this.seen = null; this.off = 0; this.rtt = 0; this.marks = []; this.sent = 0; this.with = null; this.heard = null; const turn = this.turn = {};
    this.room = null; const room = await (window.claude ? window.claude.use('room') : meet(code)).catch(() => null); if (this.turn !== turn || !this.on) { if (!window.claude) room?.onPeers(() => {})(); return; } this.room = room; if (!this.room) { this.fail = true; return; }
    this.say({ ...hello, duo: 1, with: null, ready: 0, go: null, k: null, a: null });
    this.stop = this.room.onPeers(({ peers }) => this.look(peers), () => { this.fail = true; this.lose(); });
  }
  close() { if (!this.on) return; this.on = false; this.turn = null; this.stop?.(); this.stop = null; this.mate = null; this.room?.presence({ duo: null, with: null, ready: null, go: null, k: null, a: null, c: null, e: null }).catch(() => {}); }
  say(patch) { const now = performance.now(); this.sent = now; this.room?.presence({ ...patch, c: Math.round(now), e: this.heard ? [this.heard.c, Math.round(now - this.heard.at)] : null }).catch(() => {}); }
  look(peers) {
    const me = peers.find(p => p.sameTab); if (!me || !this.on) return; this.id = me.peer; const now = performance.now();
    const all = peers.filter(p => !p.sameTab && p.kind === 'viewer' && p.presence.duo === 1);
    if (this.mate) { const m = all.find(p => p.peer === this.mate); if (m && m.presence.with === this.id) { this.back = now; return this.hear(m.presence); } if (m || peers.some(p => p.peer === this.mate)) this.lose(); return; }
    const free = all.filter(p => p.presence.with == null || p.presence.with === this.id).sort((a, b) => a.peer < b.peer ? -1 : 1)[0], pick = free ? free.peer : null;
    if (pick !== this.with) { this.with = pick; this.say({ with: pick }); }
    if (free && free.presence.with === this.id) { this.mate = free.peer; this.back = now; this.host = this.id < free.peer; this.say({ with: this.mate, ready: 0, go: null, k: null, a: null }); this.onMeet(free.presence); this.hear(free.presence); }
  }
  hear(pr) {
    if (pr === this.seen) return; this.seen = pr; const now = performance.now();
    if (Array.isArray(pr.e)) { const rtt = now - num(pr.e[0]) - num(pr.e[1]); if (rtt >= 0 && rtt < 3000 && num(pr.c)) { this.marks.push({ rtt, off: pr.c - (now - rtt / 2) }); if (this.marks.length > 60) this.marks.shift(); const best = this.marks.reduce((a, b) => b.rtt < a.rtt ? b : a); this.off = best.off; this.rtt = best.rtt; } }
    this.heard = { c: num(pr.c), at: now }; this.onData(pr);
  }
  mine(t) { return t - this.off; }                             // a time on the other Mac's clock, on this one's
  lose() { if (!this.mate) return; this.mate = null; this.with = null; this.marks = []; this.heard = null; if (this.on && !this.fail) this.say({ with: null, ready: 0, go: null, k: null, a: null }); this.onLeft(); }
  tick(every, patch) { if (!this.on || !this.room || this.fail) return; const now = performance.now(); if (this.mate && now - this.back > GRACE) { this.lose(); return; } if (now - this.sent >= every) this.say(patch()); }
}
