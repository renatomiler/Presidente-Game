// Autenticação: senhas com scrypt, sessões em cookie HttpOnly, papéis e auditoria.
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';

export function hashSenha(senha) {
  const sal = randomBytes(16);
  const h = scryptSync(String(senha), sal, 64);
  return `scrypt$${sal.toString('hex')}$${h.toString('hex')}`;
}

export function conferirSenha(senha, armazenado) {
  const [alg, salHex, hHex] = String(armazenado || '').split('$');
  if (alg !== 'scrypt' || !salHex || !hHex) return false;
  const h = scryptSync(String(senha), Buffer.from(salHex, 'hex'), 64);
  const esperado = Buffer.from(hHex, 'hex');
  return esperado.length === h.length && timingSafeEqual(esperado, h);
}

const DURACAO_DIAS = 30;

export function criarSessao(db, usuarioId) {
  const token = randomBytes(32).toString('hex');
  const expira = new Date(Date.now() + DURACAO_DIAS * 86400000).toISOString();
  db.prepare('INSERT INTO sessoes (token, usuario_id, expira_em) VALUES (?, ?, ?)').run(token, usuarioId, expira);
  db.prepare("DELETE FROM sessoes WHERE expira_em < ?").run(new Date().toISOString());
  return { token, maxAge: DURACAO_DIAS * 86400 };
}

export function lerCookie(req, nome) {
  const c = req.headers.cookie || '';
  for (const parte of c.split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) return decodeURIComponent(v.join('='));
  }
  return null;
}

export function usuarioDaSessao(db, token) {
  if (!token) return null;
  return db.prepare(`SELECT u.id, u.nome, u.email, u.papel, u.oab_numero, u.oab_uf
    FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
    WHERE s.token = ? AND s.expira_em > ? AND u.ativo = 1`).get(token, new Date().toISOString()) || null;
}

export function registrarAuditoria(db, req, acao, entidade = null, entidadeId = null, detalhes = null) {
  const u = req?.usuario;
  db.prepare(`INSERT INTO auditoria (usuario_id, usuario_nome, acao, entidade, entidade_id, detalhes, ip)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    u?.id ?? null, u?.nome ?? null, acao, entidade, entidadeId == null ? null : Number(entidadeId),
    detalhes == null ? null : (typeof detalhes === 'string' ? detalhes : JSON.stringify(detalhes)),
    req?.ip ?? null,
  );
}

// ---- Regras de acesso a itens confidenciais ----
// O chefe vê tudo. Os demais veem processos não confidenciais e os confidenciais
// de que são responsáveis ou para os quais receberam acesso.
export function podeVerProcesso(db, usuario, processoId) {
  if (!processoId) return true;
  if (usuario.papel === 'chefe') return true;
  const p = db.prepare('SELECT confidencial, responsavel_id FROM processos WHERE id = ?').get(processoId);
  if (!p) return false;
  if (!p.confidencial || p.responsavel_id === usuario.id) return true;
  return !!db.prepare('SELECT 1 FROM processo_acesso WHERE processo_id = ? AND usuario_id = ?').get(processoId, usuario.id);
}

// Trecho SQL para filtrar processos visíveis (alias da tabela de processos informado)
export function filtroProcessoVisivel(usuario, alias = 'p') {
  if (usuario.papel === 'chefe') return { sql: '1=1', params: [] };
  return {
    sql: `(${alias}.id IS NULL OR ${alias}.confidencial = 0 OR ${alias}.responsavel_id = ? OR EXISTS (SELECT 1 FROM processo_acesso pa WHERE pa.processo_id = ${alias}.id AND pa.usuario_id = ?))`,
    params: [usuario.id, usuario.id],
  };
}
