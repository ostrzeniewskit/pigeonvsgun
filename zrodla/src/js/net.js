// Sieć: jeden interfejs, trzy drogi. Każdy gracz ~20 razy na sekundę rozsyła swój stan
// (postacie + ostatnie zdarzenia z numerami), więc zgubiony pakiet niczego nie psuje.
//   net.send(stan)  net.onState(od, stan)  net.onLeave(od)  net.isHost()  net.id
const PREFIX = 'golab-strzelec-';
export const newCode = () => Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPRSTUWXYZ23456789'[Math.random() * 30 | 0]).join('');
export const cleanCode = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
export const inClaude = () => typeof window.claude?.use === 'function';

// whole: odbiorca widzi tylko ostatni stan, więc każdy musi być pełny.
export class Solo { constructor() { this.id = 'ja'; this.code = ''; this.online = false; } send() { } isHost() { return true; } close() { } }

class PeerNet { // przeglądarka–przeglądarka przez WebRTC; zakładający pokój przekazuje pakiety
  constructor() { this.online = true; this.conns = new Map(); }
  static open(code, host) {
    return new Promise((ok, no) => {
      const n = new PeerNet(); n.code = code; n.host = host;
      const fail = m => { clearTimeout(timer); no(new Error(m)); try { n.peer?.destroy(); } catch { } };
      const timer = setTimeout(() => fail('Brak odpowiedzi. Sprawdź kod pokoju i połączenie z internetem.'), 20000);
      const opt = window.PEER_OPTIONS || {};
      n.peer = host ? new window.Peer(PREFIX + code, opt) : new window.Peer(opt);
      n.peer.on('error', e => {
        const m = { 'unavailable-id': 'Ten kod jest już zajęty, spróbuj ponownie.', 'peer-unavailable': 'Nie ma pokoju o tym kodzie.', 'browser-incompatible': 'Ta przeglądarka nie obsługuje gry online.' }[e.type];
        if (!n.ready) fail(m || 'Nie udało się połączyć z serwerem gry online.');
      });
      n.peer.on('disconnected', () => { if (!n.closed && !n.peer.destroyed) setTimeout(() => { try { n.peer.reconnect(); } catch { } }, 1500); });
      n.peer.on('open', id => {
        n.id = host ? 'host' : id;
        if (host) { n.ready = true; clearTimeout(timer); ok(n); n.peer.on('connection', c => n.accept(c)); return; }
        // reliable: false = bez kolejności: jeden zgubiony pakiet nie wstrzymuje następnych; spóźnione odrzuca onState
        const c = n.up = n.peer.connect(PREFIX + code, { reliable: false, serialization: 'json' });
        c.on('open', () => { n.ready = true; clearTimeout(timer); ok(n); });
        c.on('data', d => { if (!d || typeof d !== 'object') return; if (d.full) { fail('Pokój jest pełny.'); n.lost?.('Pokój jest pełny.'); } else if (d.x) n.onLeave?.(String(d.f)); else if (d.s) n.onState?.(String(d.f), d.s); });
        c.on('close', () => { if (!n.closed) n.lost?.('Gospodarz zamknął pokój.'); });
      });
    });
  }
  accept(c) {
    c.on('open', () => {
      if (this.conns.size >= 11) { c.send({ full: 1 }); setTimeout(() => c.close(), 500); return; }
      this.conns.set(c.peer, c);
      c.on('data', d => { if (!d?.s) return; this.onState?.(c.peer, d.s); this.relay({ f: c.peer, s: d.s }, c.peer); });
      const bye = () => { if (this.conns.delete(c.peer)) { this.onLeave?.(c.peer); this.relay({ f: c.peer, x: 1 }); } };
      c.on('close', bye); c.on('error', bye); c.on('iceStateChanged', s => { if (s === 'failed' || s === 'closed') bye(); });
    });
  }
  relay(m, except) { for (const [k, c] of this.conns) if (k !== except && c.open && (c.dataChannel?.bufferedAmount || 0) < 60000) c.send(m); }
  send(s) { if (this.host) this.relay({ f: 'host', s }); else if (this.up?.open && (this.up.dataChannel?.bufferedAmount || 0) < 60000) this.up.send({ s }); }
  isHost() { return this.host; }
  close() { this.closed = true; try { this.peer.destroy(); } catch { } }
}

class RoomNet { // wewnątrz claude.ai: obecność w nazwanym pokoju artefaktu
  constructor() { this.online = this.whole = true; this.seen = new Map(); this.old = new Map(); }
  static async open(code, host) {
    const room = await Promise.race([window.claude.use('room'), new Promise(r => setTimeout(r, 25000, null))]);
    if (!room) throw new Error('Tu nie da się połączyć graczy. Zaloguj się na claude.ai i spróbuj ponownie.');
    const n = new RoomNet(); n.code = code; n.mine = host ? 1 : 0; n.t0 = Date.now();
    try { n.room = await room.join('g-' + code.toLowerCase()); } catch (e) { throw new Error(e?.code === 'not_permitted' ? 'Nie masz uprawnień do gry online na tej stronie.' : 'Nie udało się wejść do pokoju. Spróbuj ponownie.'); }
    n.id = 'ja';
    n.off = n.room.onPeers(ch => n.sync(ch.peers), () => n.lost?.('Połączenie z pokojem zostało zerwane.'));
    await n.room.presence({ h: n.mine });
    for (let i = 0; i < 40 && n.id === 'ja'; i++) await new Promise(r => setTimeout(r, 100));
    return n;
  }
  // Wołane przy zmianie w pokoju i przy każdej wysyłce: w goglach przeglądarka wstrzymuje klatki strony, więc samo onPeers mogłoby ucichnąć.
  sync(peers) {
    const here = new Set();
    for (const p of peers) { if (p.sameTab) { this.id = p.peer; continue; } if (p.kind !== 'viewer') continue; here.add(p.peer); this.seen.set(p.peer, p.presence?.h ? 1 : 0); if (this.old.get(p.peer) !== p.presence) { this.old.set(p.peer, p.presence); if (p.presence?.s) this.onState?.(p.peer, p.presence.s); } }
    for (const id of [...this.seen.keys()]) if (!here.has(id)) { this.seen.delete(id); this.old.delete(id); this.onLeave?.(id); }
  }
  send(s) { this.sync(this.room.peers()); this.room.presence({ s, h: this.isHost() ? 1 : 0 }).catch(() => { }); }
  isHost() { // gospodarzem jest założyciel; gdy wyjdzie, przejmuje najniższy identyfikator
    const hosts = [...this.seen].filter(e => e[1]).map(e => e[0]);
    if (this.mine) { if (hosts.some(h => h < this.id)) this.mine = 0; return !!this.mine; }
    if (hosts.length || Date.now() - this.t0 < 5000) return false;
    if ([...this.seen.keys()].every(k => this.id < k)) this.mine = 1; return !!this.mine;
  }
  close() { this.off?.(); this.room.leave().catch(() => { }); }
}
export const openRoom = (code, host) => {
  if (inClaude()) return RoomNet.open(code, host);
  if (!window.Peer) return Promise.reject(new Error('Brak modułu gry online w tej wersji.'));
  return PeerNet.open(code, host);
};
