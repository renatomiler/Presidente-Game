// Servidor do PRESIDENTE: serve o app (HTTPS via proxy da hospedagem) e as salas via WebSocket.
//   npm install && npm start      →  http://localhost:8080
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { RoomManager } from './rooms.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.ico': 'image/x-icon',
};

export function createServer({ timing } = {}) {
  const rooms = new RoomManager(timing ? { timing } : undefined);

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/health') {
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: true, rooms: rooms.rooms.size }));
      return;
    }
    let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
    if (path.endsWith('/')) path += 'index.html';
    const file = join(ROOT, path);
    if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
    try {
      const st = await stat(file);
      if (!st.isFile()) throw new Error('not file');
      const body = await readFile(file);
      const ext = extname(file);
      res.writeHead(200, {
        'content-type': TYPES[ext] || 'application/octet-stream',
        'cache-control': ext === '.html' || file.endsWith('sw.js') ? 'no-cache' : 'public, max-age=300',
        'x-content-type-options': 'nosniff',
      });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Não encontrado');
    }
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
  wss.on('connection', (ws) => {
    const conn = {
      ctx: null,
      send: (obj) => { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); },
      close: () => { try { ws.close(4000, 'replaced'); } catch { /* ignore */ } },
    };
    let bucket = 0;
    const leak = setInterval(() => { bucket = Math.max(0, bucket - 20); }, 1000);
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('message', (data) => {
      let msg;
      try { msg = JSON.parse(data.toString()); } catch { return; }
      if (++bucket > 60) { // limite simples contra excesso de mensagens
        conn.send({ t: 'reject', aid: msg && msg.aid, msg: 'Muitas mensagens seguidas. Aguarde um instante.' });
        return;
      }
      try { rooms.handle(conn, msg); } catch (e) { console.error(e); conn.send({ t: 'error', msg: 'Erro no servidor.' }); }
    });
    ws.on('close', () => { clearInterval(leak); rooms.disconnected(conn); });
  });
  // detecta conexões mortas (celular bloqueado, troca de rede)
  const hb = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      try { ws.ping(); } catch { /* ignore */ }
    }
  }, 15000);
  server.on('close', () => { clearInterval(hb); rooms.close(); });
  return { server, rooms, wss };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8080;
  const { server } = createServer();
  server.listen(port, () => console.log(`PRESIDENTE rodando em http://localhost:${port}`));
}
