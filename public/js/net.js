// Cliente do servidor de salas (WebSocket). O multiplayer SEMPRE exige conexão:
// toda regra é aplicada pelo servidor; o cliente apenas exibe a visão que recebe.
import { MP_SERVER } from './config.js';

function baseUrl() {
  return MP_SERVER ? MP_SERVER.replace(/\/?$/, '/') : new URL('./', location.href).href;
}

export async function checkServer() {
  if (!navigator.onLine) return { ok: false, reason: 'offline' };
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await fetch(new URL('api/health', baseUrl()), { cache: 'no-store', signal: ctrl.signal });
    if (!r.ok) return { ok: false, reason: 'no-server' };
    const j = await r.json();
    return j && j.ok ? { ok: true } : { ok: false, reason: 'no-server' };
  } catch {
    return { ok: false, reason: 'no-server' };
  } finally { clearTimeout(t); }
}

export function inviteLink(code) {
  const u = new URL('./', location.href);
  u.search = `?sala=${code}`;
  return u.href;
}

export class NetClient {
  constructor() {
    this.ws = null;
    this.handlers = new Map();
    this.closedByUser = false;
    this.retry = 0;
    this.timer = null;
    this.onOpenHook = null;
    this.status = 'idle';
  }

  url() {
    const u = new URL('ws', baseUrl());
    u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
    return u.href;
  }

  on(type, fn) { this.handlers.set(type, fn); }

  emit(type, data) {
    const fn = this.handlers.get(type);
    if (fn) fn(data);
  }

  setStatus(s) { this.status = s; this.emit('status', s); }

  connect() {
    this.closedByUser = false;
    clearTimeout(this.timer);
    return new Promise((resolve, reject) => {
      let settled = false;
      let ws;
      try { ws = new WebSocket(this.url()); } catch (e) { reject(e); return; }
      this.ws = ws;
      this.setStatus('connecting');
      ws.onopen = () => {
        this.retry = 0;
        this.setStatus('open');
        settled = true;
        resolve();
        if (this.onOpenHook) this.onOpenHook();
      };
      ws.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        this.emit(msg.t, msg);
      };
      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.setStatus('closed');
        if (!settled) { settled = true; reject(new Error('Falha ao conectar')); }
        if (!this.closedByUser) this.scheduleReconnect();
      };
      ws.onerror = () => { /* onclose cuida */ };
    });
  }

  scheduleReconnect() {
    clearTimeout(this.timer);
    const delay = Math.min(15000, 1000 * 2 ** this.retry++);
    this.setStatus('reconnecting');
    this.timer = setTimeout(() => this.connect().catch(() => {}), delay);
  }

  send(obj) {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  close() {
    this.closedByUser = true;
    clearTimeout(this.timer);
    if (this.ws) try { this.ws.close(); } catch { /* ignore */ }
    this.ws = null;
    this.setStatus('idle');
  }
}
