// Rotas da API do Jurídico Fácil.
import express from 'express';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { getConfig, setConfig, soDigitos, formatarCNJ } from './db.js';
import {
  hashSenha, conferirSenha, criarSessao, lerCookie, usuarioDaSessao, registrarAuditoria,
  podeVerProcesso, filtroProcessoVisivel,
} from './auth.js';
import { sincronizarDJEN, sincronizando, buscaDiariaSePreciso, hojeISO } from './djen.js';
import { consultarDataJud } from './datajud.js';
import { calcularPrazo, criarCalendario, feriadosNacionais } from './prazos.js';
import { montarDados, preencherModelo, instalarModelosPadrao, MARCADORES } from './documentos.js';
import { smtpConfigurado } from './email.js';
import { valorPorExtenso } from './extenso.js';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const COOKIE = 'jf_sessao';
const PAPEIS = ['chefe', 'advogado', 'equipe'];
const SIT_PUB = ['nova', 'em_analise', 'prazo_lancado', 'sem_providencia', 'arquivada'];
const TIPOS_EV = ['prazo', 'audiencia', 'pericia', 'tarefa', 'compromisso'];

class ErroHttp extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const falha = (status, msg) => { throw new ErroHttp(status, msg); };
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
function pick(obj, campos) {
  const o = {};
  for (const c of campos) if (obj && Object.prototype.hasOwnProperty.call(obj, c)) o[c] = obj[c] === '' ? null : obj[c];
  return o;
}
const idNum = (v) => (v == null || v === '' ? null : Number(v));
const dataValida = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

export function criarApp(db, opcoes = {}) {
  const fetchImpl = opcoes.fetchImpl || fetch;
  const agora = opcoes.hoje || (() => hojeISO());
  instalarModelosPadrao(db);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(express.json({ limit: '40mb' }));
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  const atualizar = (tabela, id, dados) => {
    const chaves = Object.keys(dados);
    if (!chaves.length) return;
    db.prepare(`UPDATE ${tabela} SET ${chaves.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...chaves.map((k) => dados[k]), id);
  };
  const inserir = (tabela, dados) => {
    const chaves = Object.keys(dados);
    const r = db.prepare(`INSERT INTO ${tabela} (${chaves.join(', ')}) VALUES (${chaves.map(() => '?').join(', ')})`).run(...chaves.map((k) => dados[k]));
    return Number(r.lastInsertRowid);
  };
  const calendario = (uf) => criarCalendario({ feriados: db.prepare('SELECT * FROM feriados').all(), uf });

  // ---------------- Público ----------------
  app.get('/api/health', (req, res) => res.json({ ok: true }));

  app.get('/api/estado', (req, res) => {
    const configurado = db.prepare('SELECT COUNT(*) n FROM usuarios').get().n > 0;
    const usuario = usuarioDaSessao(db, lerCookie(req, COOKIE));
    res.json({ configurado, usuario, escritorio: getConfig(db, 'escritorio_nome', '') });
  });

  const enviarCookie = (res, token, maxAge) => {
    const seguro = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${seguro}`);
  };

  app.post('/api/setup', h(async (req, res) => {
    if (db.prepare('SELECT COUNT(*) n FROM usuarios').get().n > 0) falha(409, 'O escritório já foi configurado.');
    const { escritorio, nome, email, senha, oab_numero, oab_uf } = req.body || {};
    if (!nome || !email || !senha) falha(400, 'Informe nome, e-mail e senha.');
    if (String(senha).length < 8) falha(400, 'A senha precisa ter pelo menos 8 caracteres.');
    const id = inserir('usuarios', { nome, email: String(email).trim(), senha_hash: hashSenha(senha), papel: 'chefe', oab_numero: soDigitos(oab_numero) || null, oab_uf: oab_uf ? String(oab_uf).toUpperCase() : null });
    if (escritorio) setConfig(db, 'escritorio_nome', escritorio);
    const s = criarSessao(db, id);
    enviarCookie(res, s.token, s.maxAge);
    req.usuario = { id, nome };
    registrarAuditoria(db, req, 'configuracao_inicial', 'usuario', id);
    res.json({ ok: true });
  }));

  // Limite de tentativas: 8 erros em 15 minutos por e-mail e por IP
  const tentativas = new Map();
  const bloqueado = (chave) => {
    const t = tentativas.get(chave);
    if (!t || Date.now() - t.inicio > 15 * 60000) { tentativas.delete(chave); return false; }
    return t.n >= 8;
  };
  const errou = (chave) => {
    const t = tentativas.get(chave);
    if (!t || Date.now() - t.inicio > 15 * 60000) tentativas.set(chave, { n: 1, inicio: Date.now() }); else t.n++;
  };
  app.post('/api/login', h(async (req, res) => {
    const { email, senha } = req.body || {};
    const chaves = [`e:${String(email || '').trim().toLowerCase()}`, `i:${req.ip}`];
    if (chaves.some(bloqueado)) falha(429, 'Muitas tentativas. Aguarde 15 minutos e tente novamente.');
    const u = db.prepare('SELECT * FROM usuarios WHERE email = ? AND ativo = 1').get(String(email || '').trim());
    if (!u || !conferirSenha(senha, u.senha_hash)) {
      chaves.forEach(errou);
      registrarAuditoria(db, req, 'login_falhou', 'usuario', u?.id ?? null, { email });
      falha(401, 'E-mail ou senha incorretos.');
    }
    chaves.forEach((c) => tentativas.delete(c));
    const s = criarSessao(db, u.id);
    enviarCookie(res, s.token, s.maxAge);
    req.usuario = u;
    registrarAuditoria(db, req, 'login', 'usuario', u.id);
    buscaDiariaSePreciso(db, { fetchImpl, hoje: agora() });
    res.json({ ok: true });
  }));

  app.post('/api/logout', (req, res) => {
    const t = lerCookie(req, COOKIE);
    if (t) db.prepare('DELETE FROM sessoes WHERE token = ?').run(t);
    enviarCookie(res, '', 0);
    res.json({ ok: true });
  });

  // ---------------- Autenticado ----------------
  app.use('/api', (req, res, next) => {
    const u = usuarioDaSessao(db, lerCookie(req, COOKIE));
    if (!u) return res.status(401).json({ erro: 'Sessão expirada. Entre novamente.' });
    req.usuario = u;
    buscaDiariaSePreciso(db, { fetchImpl, hoje: agora() });
    next();
  });
  const soChefe = (req, res, next) => (req.usuario.papel === 'chefe' ? next() : res.status(403).json({ erro: 'Apenas o chefe do escritório pode fazer isso.' }));
  const exigirProcesso = (req, processoId) => {
    if (processoId && !podeVerProcesso(db, req.usuario, processoId)) falha(403, 'Processo confidencial: acesso restrito.');
  };

  app.get('/api/eu', (req, res) => res.json(req.usuario));
  app.put('/api/eu', h(async (req, res) => {
    const { nome, senha_atual, senha_nova } = req.body || {};
    if (nome) atualizar('usuarios', req.usuario.id, { nome });
    if (senha_nova) {
      const u = db.prepare('SELECT senha_hash FROM usuarios WHERE id = ?').get(req.usuario.id);
      if (!conferirSenha(senha_atual, u.senha_hash)) falha(400, 'Senha atual incorreta.');
      if (String(senha_nova).length < 8) falha(400, 'A nova senha precisa ter pelo menos 8 caracteres.');
      atualizar('usuarios', req.usuario.id, { senha_hash: hashSenha(senha_nova) });
      registrarAuditoria(db, req, 'alterou_senha', 'usuario', req.usuario.id);
    }
    res.json({ ok: true });
  }));

  // ---------------- Início ----------------
  app.get('/api/inicio', (req, res) => {
    const u = req.usuario;
    const hoje = agora();
    const f = filtroProcessoVisivel(u);
    const pubs = db.prepare(`SELECT pub.id, pub.data_disponibilizacao, pub.tribunal, pub.tipo, pub.numero_processo, pub.situacao, substr(pub.texto, 1, 220) AS resumo, p.titulo AS processo_titulo
      FROM publicacoes pub LEFT JOIN processos p ON p.id = pub.processo_id
      WHERE pub.responsavel_id = ? AND pub.situacao IN ('nova','em_analise') AND ${f.sql}
      ORDER BY pub.data_disponibilizacao DESC LIMIT 20`).all(u.id, ...f.params);
    const eventos = db.prepare(`SELECT e.*, p.numero AS processo_numero, p.titulo AS processo_titulo
      FROM eventos e LEFT JOIN processos p ON p.id = e.processo_id
      WHERE e.responsavel_id = ? AND e.status = 'pendente' AND e.data <= date(?, '+15 days') AND ${f.sql}
      ORDER BY e.data, e.hora LIMIT 50`).all(u.id, hoje, ...f.params);
    const aConferir = db.prepare(`SELECT COUNT(*) n FROM eventos WHERE responsavel_id = ? AND tipo = 'prazo' AND status = 'pendente' AND conferido_em IS NULL`).get(u.id).n;
    const resultado = {
      hoje,
      publicacoes: pubs,
      eventos,
      atrasados: eventos.filter((e) => e.data < hoje).length,
      a_conferir: aConferir,
      djen: { ultima: getConfig(db, 'djen_ultima_execucao'), resultado: JSON.parse(getConfig(db, 'djen_ultimo_resultado', 'null')), buscando: sincronizando() },
      sem_oab: !u.oab_numero && u.papel !== 'equipe',
    };
    if (u.papel === 'chefe') {
      resultado.equipe = db.prepare(`SELECT u.id, u.nome, u.papel,
        (SELECT COUNT(*) FROM publicacoes WHERE responsavel_id = u.id AND situacao IN ('nova','em_analise')) AS publicacoes_pendentes,
        (SELECT COUNT(*) FROM eventos WHERE responsavel_id = u.id AND status = 'pendente' AND data < ?) AS atrasados,
        (SELECT COUNT(*) FROM eventos WHERE responsavel_id = u.id AND status = 'pendente' AND tipo = 'prazo' AND data BETWEEN ? AND date(?, '+7 days')) AS prazos_semana,
        (SELECT COUNT(*) FROM eventos WHERE responsavel_id = u.id AND status = 'pendente' AND tipo = 'prazo' AND conferido_em IS NULL) AS a_conferir
        FROM usuarios u WHERE u.ativo = 1 ORDER BY u.nome`).all(hoje, hoje, hoje);
      resultado.sem_responsavel = db.prepare(`SELECT COUNT(*) n FROM publicacoes WHERE responsavel_id IS NULL AND situacao IN ('nova','em_analise')`).get().n;
    }
    res.json(resultado);
  });

  // ---------------- Equipe ----------------
  app.get('/api/usuarios', (req, res) => {
    const campos = req.usuario.papel === 'chefe' ? 'id, nome, email, papel, oab_numero, oab_uf, ativo, criado_em' : 'id, nome, papel, oab_numero, oab_uf, ativo';
    res.json(db.prepare(`SELECT ${campos} FROM usuarios ORDER BY ativo DESC, nome`).all());
  });
  app.post('/api/usuarios', soChefe, h(async (req, res) => {
    const d = pick(req.body, ['nome', 'email', 'papel', 'oab_numero', 'oab_uf']);
    if (!d.nome || !d.email || !req.body.senha) falha(400, 'Informe nome, e-mail e senha provisória.');
    if (String(req.body.senha).length < 8) falha(400, 'A senha precisa ter pelo menos 8 caracteres.');
    if (d.papel && !PAPEIS.includes(d.papel)) falha(400, 'Papel inválido.');
    if (db.prepare('SELECT 1 FROM usuarios WHERE email = ?').get(d.email)) falha(409, 'Já existe usuário com este e-mail.');
    d.oab_numero = soDigitos(d.oab_numero) || null;
    d.oab_uf = d.oab_uf ? String(d.oab_uf).toUpperCase() : null;
    const id = inserir('usuarios', { ...d, senha_hash: hashSenha(req.body.senha) });
    registrarAuditoria(db, req, 'criou', 'usuario', id, { nome: d.nome, papel: d.papel });
    res.json({ id });
  }));
  app.put('/api/usuarios/:id', soChefe, h(async (req, res) => {
    const id = Number(req.params.id);
    const d = pick(req.body, ['nome', 'email', 'papel', 'oab_numero', 'oab_uf', 'ativo']);
    if (d.papel && !PAPEIS.includes(d.papel)) falha(400, 'Papel inválido.');
    if (id === req.usuario.id && (d.papel && d.papel !== 'chefe' || d.ativo === 0 || d.ativo === false)) falha(400, 'Você não pode remover o seu próprio acesso de chefe.');
    if ('oab_numero' in d) d.oab_numero = soDigitos(d.oab_numero) || null;
    if (d.oab_uf) d.oab_uf = String(d.oab_uf).toUpperCase();
    if ('ativo' in d) d.ativo = d.ativo ? 1 : 0;
    if (req.body.senha) {
      if (String(req.body.senha).length < 8) falha(400, 'A senha precisa ter pelo menos 8 caracteres.');
      d.senha_hash = hashSenha(req.body.senha);
    }
    atualizar('usuarios', id, d);
    if (d.ativo === 0) db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').run(id);
    const { senha_hash, ...log } = d;
    registrarAuditoria(db, req, 'alterou', 'usuario', id, { ...log, senha: senha_hash ? 'redefinida' : undefined });
    res.json({ ok: true });
  }));

  // ---------------- Publicações (DJEN) ----------------
  app.get('/api/publicacoes', (req, res) => {
    const f = filtroProcessoVisivel(req.usuario);
    const where = [f.sql];
    const params = [...f.params];
    const { situacao, responsavel, q, de, ate } = req.query;
    if (situacao === 'pendentes') where.push("pub.situacao IN ('nova','em_analise')");
    else if (situacao && SIT_PUB.includes(situacao)) { where.push('pub.situacao = ?'); params.push(situacao); }
    if (responsavel === 'eu') { where.push('pub.responsavel_id = ?'); params.push(req.usuario.id); }
    else if (responsavel === 'nenhum') where.push('pub.responsavel_id IS NULL');
    else if (responsavel) { where.push('pub.responsavel_id = ?'); params.push(Number(responsavel)); }
    if (de) { where.push('pub.data_disponibilizacao >= ?'); params.push(de); }
    if (ate) { where.push('pub.data_disponibilizacao <= ?'); params.push(ate); }
    if (q) {
      where.push('(pub.texto LIKE ? OR pub.numero_processo LIKE ? OR pub.numero_digitos LIKE ? OR pub.orgao LIKE ? OR p.titulo LIKE ?)');
      const like = `%${q}%`;
      params.push(like, like, `%${soDigitos(q) || q}%`, like, like);
    }
    res.json(db.prepare(`SELECT pub.id, pub.data_disponibilizacao, pub.tribunal, pub.orgao, pub.tipo, pub.classe, pub.numero_processo,
      pub.situacao, pub.responsavel_id, pub.processo_id, pub.oab, substr(pub.texto, 1, 300) AS resumo,
      u.nome AS responsavel_nome, p.titulo AS processo_titulo
      FROM publicacoes pub LEFT JOIN processos p ON p.id = pub.processo_id LEFT JOIN usuarios u ON u.id = pub.responsavel_id
      WHERE ${where.join(' AND ')} ORDER BY pub.data_disponibilizacao DESC, pub.id DESC LIMIT 300`).all(...params));
  });

  app.get('/api/publicacoes/:id', (req, res) => {
    const pub = db.prepare(`SELECT pub.*, u.nome AS responsavel_nome, p.titulo AS processo_titulo, p.uf AS processo_uf
      FROM publicacoes pub LEFT JOIN usuarios u ON u.id = pub.responsavel_id LEFT JOIN processos p ON p.id = pub.processo_id WHERE pub.id = ?`).get(Number(req.params.id));
    if (!pub) return res.status(404).json({ erro: 'Publicação não encontrada.' });
    exigirProcesso(req, pub.processo_id);
    pub.eventos = db.prepare('SELECT id, tipo, titulo, data, status, conferido_em FROM eventos WHERE publicacao_id = ? ORDER BY data').all(pub.id);
    if (!pub.processo_id && pub.numero_digitos) {
      pub.processo_sugerido = db.prepare('SELECT id, titulo FROM processos WHERE numero_digitos = ?').get(pub.numero_digitos) || null;
    }
    res.json(pub);
  });

  app.put('/api/publicacoes/:id', h(async (req, res) => {
    const id = Number(req.params.id);
    const pub = db.prepare('SELECT * FROM publicacoes WHERE id = ?').get(id);
    if (!pub) falha(404, 'Publicação não encontrada.');
    exigirProcesso(req, pub.processo_id);
    const d = pick(req.body, ['situacao', 'responsavel_id', 'processo_id']);
    if (d.situacao && !SIT_PUB.includes(d.situacao)) falha(400, 'Situação inválida.');
    if ('processo_id' in d) { d.processo_id = idNum(d.processo_id); exigirProcesso(req, d.processo_id); }
    if ('responsavel_id' in d) d.responsavel_id = idNum(d.responsavel_id);
    atualizar('publicacoes', id, d);
    if (d.processo_id) vincularEventos(d.processo_id);
    registrarAuditoria(db, req, 'alterou', 'publicacao', id, d);
    res.json({ ok: true });
  }));

  app.post('/api/publicacoes/buscar', h(async (req, res) => {
    registrarAuditoria(db, req, 'pediu_busca_djen', 'publicacao');
    const r = await sincronizarDJEN(db, { fetchImpl, hoje: agora(), motivo: `pedido de ${req.usuario.nome}` });
    res.json(r);
  }));

  // ---------------- Prazos ----------------
  app.post('/api/prazos/calcular', h(async (req, res) => {
    const { marco, data, dias, contagem, dobro, uf } = req.body || {};
    try {
      res.json(calcularPrazo({ marco, data, dias: Number(dias), contagem, dobro: !!dobro, calendario: calendario(uf) }));
    } catch (e) { falha(400, e.message); }
  }));

  // ---------------- Agenda (eventos) ----------------
  const CAMPOS_EV = ['tipo', 'titulo', 'descricao', 'processo_id', 'publicacao_id', 'responsavel_id', 'data', 'hora', 'local', 'status',
    'prazo_dias', 'prazo_contagem', 'data_sugerida', 'memoria_calculo', 'lembrete_dias'];
  const validarEvento = (d, novo) => {
    if (novo && (!d.titulo || !d.data)) falha(400, 'Informe título e data.');
    if (d.tipo && !TIPOS_EV.includes(d.tipo)) falha(400, 'Tipo inválido.');
    if (d.data && !dataValida(d.data)) falha(400, 'Data inválida.');
    if (d.status && !['pendente', 'concluido', 'cancelado'].includes(d.status)) falha(400, 'Status inválido.');
    for (const k of ['processo_id', 'publicacao_id', 'responsavel_id', 'prazo_dias', 'lembrete_dias']) if (k in d) d[k] = idNum(d[k]);
    if (Array.isArray(d.memoria_calculo)) d.memoria_calculo = d.memoria_calculo.join('\n');
  };

  app.get('/api/eventos', (req, res) => {
    const f = filtroProcessoVisivel(req.usuario);
    const where = [f.sql];
    const params = [...f.params];
    const { de, ate, responsavel, tipo, status, processo_id, conferir } = req.query;
    if (de) { where.push('e.data >= ?'); params.push(de); }
    if (ate) { where.push('e.data <= ?'); params.push(ate); }
    if (responsavel === 'eu') { where.push('e.responsavel_id = ?'); params.push(req.usuario.id); }
    else if (responsavel) { where.push('e.responsavel_id = ?'); params.push(Number(responsavel)); }
    if (tipo) { where.push('e.tipo = ?'); params.push(tipo); }
    if (status) { where.push('e.status = ?'); params.push(status); }
    if (processo_id) { where.push('e.processo_id = ?'); params.push(Number(processo_id)); }
    if (conferir) where.push("e.tipo = 'prazo' AND e.status = 'pendente' AND e.conferido_em IS NULL");
    res.json(db.prepare(`SELECT e.*, u.nome AS responsavel_nome, c.nome AS conferido_nome, p.numero AS processo_numero, p.titulo AS processo_titulo
      FROM eventos e LEFT JOIN usuarios u ON u.id = e.responsavel_id LEFT JOIN usuarios c ON c.id = e.conferido_por
      LEFT JOIN processos p ON p.id = e.processo_id
      WHERE ${where.join(' AND ')} ORDER BY e.data, e.hora IS NULL, e.hora LIMIT 1000`).all(...params));
  });

  app.get('/api/eventos/:id', h(async (req, res) => {
    const e = db.prepare(`SELECT e.*, u.nome AS responsavel_nome, c.nome AS conferido_nome, p.numero AS processo_numero, p.titulo AS processo_titulo, p.uf AS processo_uf
      FROM eventos e LEFT JOIN usuarios u ON u.id = e.responsavel_id LEFT JOIN usuarios c ON c.id = e.conferido_por
      LEFT JOIN processos p ON p.id = e.processo_id WHERE e.id = ?`).get(Number(req.params.id));
    if (!e) falha(404, 'Item não encontrado.');
    exigirProcesso(req, e.processo_id);
    res.json(e);
  }));

  app.post('/api/eventos', h(async (req, res) => {
    const d = pick(req.body, CAMPOS_EV);
    validarEvento(d, true);
    exigirProcesso(req, d.processo_id);
    d.tipo ||= 'tarefa';
    d.responsavel_id ??= req.usuario.id;
    if (d.lembrete_dias === undefined) d.lembrete_dias = 1;
    d.criado_por = req.usuario.id;
    if (req.body.conferido) { d.conferido_por = req.usuario.id; d.conferido_em = new Date().toISOString(); }
    const id = inserir('eventos', d);
    if (d.publicacao_id && d.tipo === 'prazo') {
      db.prepare("UPDATE publicacoes SET situacao = 'prazo_lancado' WHERE id = ? AND situacao IN ('nova','em_analise')").run(d.publicacao_id);
    }
    registrarAuditoria(db, req, 'criou', 'evento', id, { tipo: d.tipo, titulo: d.titulo, data: d.data, conferido: !!req.body.conferido });
    res.json({ id });
  }));

  const eventoVisivel = (req, id) => {
    const ev = db.prepare('SELECT * FROM eventos WHERE id = ?').get(id);
    if (!ev) falha(404, 'Item não encontrado.');
    exigirProcesso(req, ev.processo_id);
    return ev;
  };

  app.put('/api/eventos/:id', h(async (req, res) => {
    const id = Number(req.params.id);
    const ev = eventoVisivel(req, id);
    const d = pick(req.body, CAMPOS_EV);
    validarEvento(d, false);
    if ('processo_id' in d) exigirProcesso(req, d.processo_id);
    // Mudou a data de um prazo já conferido: precisa ser conferido de novo.
    if (d.data && d.data !== ev.data && ev.tipo === 'prazo') { d.conferido_por = null; d.conferido_em = null; }
    if (d.data && d.data !== ev.data) d.lembrete_enviado_em = null;
    if (req.body.conferido) { d.conferido_por = req.usuario.id; d.conferido_em = new Date().toISOString(); }
    atualizar('eventos', id, d);
    registrarAuditoria(db, req, 'alterou', 'evento', id, { ...d, memoria_calculo: undefined });
    res.json({ ok: true });
  }));

  app.post('/api/eventos/:id/conferir', h(async (req, res) => {
    const id = Number(req.params.id);
    eventoVisivel(req, id);
    atualizar('eventos', id, { conferido_por: req.usuario.id, conferido_em: new Date().toISOString() });
    registrarAuditoria(db, req, 'conferiu_prazo', 'evento', id);
    res.json({ ok: true });
  }));

  app.delete('/api/eventos/:id', h(async (req, res) => {
    const id = Number(req.params.id);
    const ev = eventoVisivel(req, id);
    db.prepare('DELETE FROM eventos WHERE id = ?').run(id);
    registrarAuditoria(db, req, 'excluiu', 'evento', id, { tipo: ev.tipo, titulo: ev.titulo, data: ev.data });
    res.json({ ok: true });
  }));

  // ---------------- Contatos ----------------
  const CAMPOS_CONTATO = ['tipo', 'nome', 'cpf_cnpj', 'rg', 'nacionalidade', 'estado_civil', 'profissao', 'endereco', 'cidade', 'uf', 'cep', 'email', 'telefone', 'observacoes'];
  app.get('/api/contatos', (req, res) => {
    const q = req.query.q ? `%${req.query.q}%` : '%';
    res.json(db.prepare(`SELECT id, tipo, nome, cpf_cnpj, email, telefone, cidade, uf FROM contatos
      WHERE nome LIKE ? OR IFNULL(cpf_cnpj,'') LIKE ? OR IFNULL(email,'') LIKE ? ORDER BY nome LIMIT 500`).all(q, q, q));
  });
  app.get('/api/contatos/:id', (req, res) => {
    const c = db.prepare('SELECT * FROM contatos WHERE id = ?').get(Number(req.params.id));
    if (!c) return res.status(404).json({ erro: 'Contato não encontrado.' });
    const f = filtroProcessoVisivel(req.usuario);
    c.processos = db.prepare(`SELECT DISTINCT p.id, p.numero, p.titulo, p.situacao FROM processos p
      LEFT JOIN processo_partes pp ON pp.processo_id = p.id
      WHERE (p.cliente_id = ? OR pp.contato_id = ?) AND ${f.sql} ORDER BY p.titulo`).all(c.id, c.id, ...f.params);
    c.documentos = db.prepare('SELECT id, nome, mime, tamanho, criado_em FROM documentos WHERE contato_id = ? AND processo_id IS NULL ORDER BY criado_em DESC').all(c.id);
    c.contratos = db.prepare('SELECT id, modalidade, valor, percentual_exito, criado_em FROM contratos WHERE cliente_id = ? ORDER BY criado_em DESC').all(c.id);
    res.json(c);
  });
  app.post('/api/contatos', h(async (req, res) => {
    const d = pick(req.body, CAMPOS_CONTATO);
    if (!d.nome) falha(400, 'Informe o nome.');
    const id = inserir('contatos', d);
    registrarAuditoria(db, req, 'criou', 'contato', id, { nome: d.nome });
    res.json({ id });
  }));
  app.put('/api/contatos/:id', h(async (req, res) => {
    const id = Number(req.params.id);
    atualizar('contatos', id, pick(req.body, CAMPOS_CONTATO));
    registrarAuditoria(db, req, 'alterou', 'contato', id);
    res.json({ ok: true });
  }));
  app.delete('/api/contatos/:id', soChefe, h(async (req, res) => {
    const id = Number(req.params.id);
    const c = db.prepare('SELECT nome FROM contatos WHERE id = ?').get(id);
    db.prepare('DELETE FROM contatos WHERE id = ?').run(id);
    registrarAuditoria(db, req, 'excluiu', 'contato', id, c);
    res.json({ ok: true });
  }));

  // ---------------- Processos ----------------
  const CAMPOS_PROC = ['numero', 'titulo', 'cliente_id', 'parte_contraria', 'tribunal', 'orgao', 'classe', 'assunto', 'area', 'uf',
    'valor_causa', 'situacao', 'responsavel_id', 'confidencial', 'observacoes'];
  const normalizarProc = (d) => {
    if ('numero' in d) { d.numero = d.numero ? formatarCNJ(d.numero) : null; d.numero_digitos = soDigitos(d.numero) || null; }
    for (const k of ['cliente_id', 'responsavel_id']) if (k in d) d[k] = idNum(d[k]);
    if ('confidencial' in d) d.confidencial = d.confidencial ? 1 : 0;
    if ('valor_causa' in d) d.valor_causa = d.valor_causa == null ? null : Number(String(d.valor_causa).replace(/\./g, '').replace(',', '.')) || null;
    if (d.uf) d.uf = String(d.uf).toUpperCase();
  };
  // Vincula publicações já recebidas que tenham o mesmo número
  const vincularPublicacoes = (processoId, digitos, responsavelId) => {
    if (!digitos) return;
    db.prepare('UPDATE publicacoes SET processo_id = ? WHERE processo_id IS NULL AND numero_digitos = ?').run(processoId, digitos);
    if (responsavelId) db.prepare("UPDATE publicacoes SET responsavel_id = ? WHERE processo_id = ? AND situacao = 'nova'").run(responsavelId, processoId);
    vincularEventos(processoId);
  };
  // Prazos lançados a partir de publicações passam a pertencer ao processo vinculado
  const vincularEventos = (processoId) => db.prepare(`UPDATE eventos SET processo_id = ?
    WHERE processo_id IS NULL AND publicacao_id IN (SELECT id FROM publicacoes WHERE processo_id = ?)`).run(processoId, processoId);

  app.get('/api/processos', (req, res) => {
    const f = filtroProcessoVisivel(req.usuario);
    const where = [f.sql];
    const params = [...f.params];
    const { q, responsavel, situacao } = req.query;
    if (q) {
      where.push('(p.titulo LIKE ? OR IFNULL(p.numero_digitos,\'\') LIKE ? OR IFNULL(c.nome,\'\') LIKE ? OR IFNULL(p.parte_contraria,\'\') LIKE ?)');
      params.push(`%${q}%`, `%${soDigitos(q) || q}%`, `%${q}%`, `%${q}%`);
    }
    if (responsavel === 'eu') { where.push('p.responsavel_id = ?'); params.push(req.usuario.id); }
    else if (responsavel) { where.push('p.responsavel_id = ?'); params.push(Number(responsavel)); }
    if (situacao) { where.push('p.situacao = ?'); params.push(situacao); }
    res.json(db.prepare(`SELECT p.id, p.numero, p.titulo, p.tribunal, p.orgao, p.situacao, p.confidencial, p.area,
      c.nome AS cliente_nome, u.nome AS responsavel_nome,
      (SELECT MIN(data) FROM eventos WHERE processo_id = p.id AND status = 'pendente' AND tipo = 'prazo') AS proximo_prazo
      FROM processos p LEFT JOIN contatos c ON c.id = p.cliente_id LEFT JOIN usuarios u ON u.id = p.responsavel_id
      WHERE ${where.join(' AND ')} ORDER BY p.situacao = 'ativo' DESC, p.titulo LIMIT 1000`).all(...params));
  });

  app.get('/api/processos/:id', h(async (req, res) => {
    const id = Number(req.params.id);
    const p = db.prepare(`SELECT p.*, c.nome AS cliente_nome, u.nome AS responsavel_nome FROM processos p
      LEFT JOIN contatos c ON c.id = p.cliente_id LEFT JOIN usuarios u ON u.id = p.responsavel_id WHERE p.id = ?`).get(id);
    if (!p) falha(404, 'Processo não encontrado.');
    exigirProcesso(req, id);
    p.datajud = p.datajud_json ? JSON.parse(p.datajud_json) : null;
    delete p.datajud_json;
    p.partes = db.prepare('SELECT pp.id, pp.polo, c.id AS contato_id, c.nome, c.cpf_cnpj FROM processo_partes pp JOIN contatos c ON c.id = pp.contato_id WHERE pp.processo_id = ?').all(id);
    p.acesso = db.prepare('SELECT usuario_id FROM processo_acesso WHERE processo_id = ?').all(id).map((r) => r.usuario_id);
    p.eventos = db.prepare(`SELECT e.*, u.nome AS responsavel_nome FROM eventos e LEFT JOIN usuarios u ON u.id = e.responsavel_id WHERE processo_id = ? ORDER BY data DESC`).all(id);
    p.publicacoes = db.prepare('SELECT id, data_disponibilizacao, tipo, orgao, situacao, substr(texto, 1, 200) AS resumo FROM publicacoes WHERE processo_id = ? ORDER BY data_disponibilizacao DESC').all(id);
    p.documentos = db.prepare(`SELECT d.id, d.nome, d.mime, d.tamanho, d.criado_em, u.nome AS enviado_por_nome FROM documentos d LEFT JOIN usuarios u ON u.id = d.enviado_por WHERE processo_id = ? ORDER BY d.criado_em DESC`).all(id);
    p.contratos = db.prepare('SELECT id, modalidade, valor, percentual_exito, criado_em FROM contratos WHERE processo_id = ?').all(id);
    if (p.confidencial) registrarAuditoria(db, req, 'visualizou_confidencial', 'processo', id);
    res.json(p);
  }));

  app.post('/api/processos', h(async (req, res) => {
    const d = pick(req.body, CAMPOS_PROC);
    if (!d.titulo) falha(400, 'Informe o título (ex.: Ação de cobrança — Fulano x Beltrano).');
    normalizarProc(d);
    d.responsavel_id ??= req.usuario.id;
    const id = inserir('processos', d);
    if (d.cliente_id) inserir('processo_partes', { processo_id: id, contato_id: d.cliente_id, polo: 'cliente' });
    vincularPublicacoes(id, d.numero_digitos, d.responsavel_id);
    registrarAuditoria(db, req, 'criou', 'processo', id, { titulo: d.titulo, numero: d.numero, confidencial: d.confidencial });
    res.json({ id });
  }));

  app.put('/api/processos/:id', h(async (req, res) => {
    const id = Number(req.params.id);
    exigirProcesso(req, id);
    const d = pick(req.body, CAMPOS_PROC);
    if ('confidencial' in d && req.usuario.papel !== 'chefe') {
      const atual = db.prepare('SELECT responsavel_id FROM processos WHERE id = ?').get(id);
      if (atual?.responsavel_id !== req.usuario.id) falha(403, 'Só o chefe ou o responsável pode mudar a confidencialidade.');
    }
    normalizarProc(d);
    atualizar('processos', id, d);
    if (d.numero_digitos) vincularPublicacoes(id, d.numero_digitos, null);
    registrarAuditoria(db, req, 'alterou', 'processo', id, d);
    res.json({ ok: true });
  }));

  app.delete('/api/processos/:id', soChefe, h(async (req, res) => {
    const id = Number(req.params.id);
    const p = db.prepare('SELECT titulo, numero FROM processos WHERE id = ?').get(id);
    db.prepare('DELETE FROM processos WHERE id = ?').run(id);
    registrarAuditoria(db, req, 'excluiu', 'processo', id, p);
    res.json({ ok: true });
  }));

  app.post('/api/processos/:id/partes', h(async (req, res) => {
    const id = Number(req.params.id);
    exigirProcesso(req, id);
    const contato = idNum(req.body?.contato_id);
    if (!contato) falha(400, 'Escolha o contato.');
    const pid = inserir('processo_partes', { processo_id: id, contato_id: contato, polo: req.body.polo || 'cliente' });
    registrarAuditoria(db, req, 'adicionou_parte', 'processo', id, { contato, polo: req.body.polo });
    res.json({ id: pid });
  }));
  app.delete('/api/processos/:id/partes/:pid', h(async (req, res) => {
    const id = Number(req.params.id);
    exigirProcesso(req, id);
    db.prepare('DELETE FROM processo_partes WHERE id = ? AND processo_id = ?').run(Number(req.params.pid), id);
    registrarAuditoria(db, req, 'removeu_parte', 'processo', id);
    res.json({ ok: true });
  }));
  app.put('/api/processos/:id/acesso', h(async (req, res) => {
    const id = Number(req.params.id);
    const p = db.prepare('SELECT responsavel_id FROM processos WHERE id = ?').get(id);
    if (!p) falha(404, 'Processo não encontrado.');
    if (req.usuario.papel !== 'chefe' && p.responsavel_id !== req.usuario.id) falha(403, 'Só o chefe ou o responsável define quem acessa.');
    const ids = (req.body?.usuarios || []).map(Number).filter(Boolean);
    db.prepare('DELETE FROM processo_acesso WHERE processo_id = ?').run(id);
    for (const u of ids) db.prepare('INSERT OR IGNORE INTO processo_acesso (processo_id, usuario_id) VALUES (?, ?)').run(id, u);
    registrarAuditoria(db, req, 'alterou_acesso', 'processo', id, { usuarios: ids });
    res.json({ ok: true });
  }));

  // ---------------- DataJud ----------------
  app.get('/api/datajud', h(async (req, res) => {
    try {
      const r = await consultarDataJud(String(req.query.numero || ''), { fetchImpl });
      registrarAuditoria(db, req, 'consultou_datajud', null, null, { numero: req.query.numero });
      res.json(r);
    } catch (e) { falha(502, e.message); }
  }));
  app.post('/api/processos/:id/datajud', h(async (req, res) => {
    const id = Number(req.params.id);
    exigirProcesso(req, id);
    const p = db.prepare('SELECT numero, tribunal, orgao, classe, assunto FROM processos WHERE id = ?').get(id);
    if (!p?.numero) falha(400, 'Cadastre o número do processo para consultar o DataJud.');
    let r;
    try { r = await consultarDataJud(p.numero, { fetchImpl }); } catch (e) { falha(502, e.message); }
    const d = { datajud_json: JSON.stringify(r), datajud_em: new Date().toISOString() };
    if (r.encontrado) {
      if (!p.tribunal && r.tribunal) d.tribunal = r.tribunal;
      if (!p.orgao && r.orgao) d.orgao = r.orgao;
      if (!p.classe && r.classe) d.classe = r.classe;
      if (!p.assunto && r.assuntos?.length) d.assunto = r.assuntos.join('; ');
    }
    atualizar('processos', id, d);
    registrarAuditoria(db, req, 'consultou_datajud', 'processo', id, { encontrado: r.encontrado });
    res.json(r);
  }));

  // ---------------- Documentos ----------------
  app.post('/api/documentos', h(async (req, res) => {
    const { processo_id, contato_id, nome, mime, base64 } = req.body || {};
    if (!nome || !base64) falha(400, 'Arquivo não recebido.');
    exigirProcesso(req, idNum(processo_id));
    const buf = Buffer.from(base64, 'base64');
    if (buf.length > 25 * 1024 * 1024) falha(413, 'Arquivo acima de 25 MB.');
    const id = inserir('documentos', { processo_id: idNum(processo_id), contato_id: idNum(contato_id), nome, mime: mime || 'application/octet-stream', tamanho: buf.length, conteudo: buf, enviado_por: req.usuario.id });
    registrarAuditoria(db, req, 'anexou_documento', 'documento', id, { nome, processo_id, contato_id });
    res.json({ id });
  }));
  const enviarArquivo = (res, nome, mime, buf, inline = false) => {
    res.setHeader('Content-Type', mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${encodeURIComponent(nome).replace(/%20/g, ' ')}"; filename*=UTF-8''${encodeURIComponent(nome)}`);
    res.end(Buffer.from(buf));
  };
  app.get('/api/documentos/:id', h(async (req, res) => {
    const d = db.prepare('SELECT * FROM documentos WHERE id = ?').get(Number(req.params.id));
    if (!d) falha(404, 'Documento não encontrado.');
    exigirProcesso(req, d.processo_id);
    registrarAuditoria(db, req, 'baixou_documento', 'documento', d.id, { nome: d.nome });
    enviarArquivo(res, d.nome, d.mime, d.conteudo, req.query.ver === '1');
  }));
  app.delete('/api/documentos/:id', h(async (req, res) => {
    const d = db.prepare('SELECT id, nome, processo_id FROM documentos WHERE id = ?').get(Number(req.params.id));
    if (!d) falha(404, 'Documento não encontrado.');
    exigirProcesso(req, d.processo_id);
    db.prepare('DELETE FROM documentos WHERE id = ?').run(d.id);
    registrarAuditoria(db, req, 'excluiu_documento', 'documento', d.id, { nome: d.nome });
    res.json({ ok: true });
  }));

  // ---------------- Modelos e contratos ----------------
  app.get('/api/modelos', (req, res) => res.json({
    modelos: db.prepare('SELECT id, nome, categoria, criado_em FROM modelos ORDER BY categoria, nome').all(),
    marcadores: MARCADORES,
  }));
  app.post('/api/modelos', h(async (req, res) => {
    const { nome, categoria, base64 } = req.body || {};
    if (!nome || !base64) falha(400, 'Envie um arquivo .docx.');
    const buf = Buffer.from(base64, 'base64');
    try { preencherModelo(buf, {}); } catch (e) { falha(400, `O modelo tem marcadores inválidos: ${e.properties?.errors?.map((x) => x.properties?.explanation).join('; ') || e.message}`); }
    const id = inserir('modelos', { nome, categoria: categoria || 'outro', conteudo: buf, criado_por: req.usuario.id });
    registrarAuditoria(db, req, 'criou', 'modelo', id, { nome });
    res.json({ id });
  }));
  app.get('/api/modelos/:id/arquivo', h(async (req, res) => {
    const m = db.prepare('SELECT * FROM modelos WHERE id = ?').get(Number(req.params.id));
    if (!m) falha(404, 'Modelo não encontrado.');
    enviarArquivo(res, `${m.nome}.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', m.conteudo);
  }));
  app.delete('/api/modelos/:id', soChefe, h(async (req, res) => {
    db.prepare('DELETE FROM modelos WHERE id = ?').run(Number(req.params.id));
    registrarAuditoria(db, req, 'excluiu', 'modelo', Number(req.params.id));
    res.json({ ok: true });
  }));

  app.post('/api/modelos/:id/gerar', h(async (req, res) => {
    const m = db.prepare('SELECT * FROM modelos WHERE id = ?').get(Number(req.params.id));
    if (!m) falha(404, 'Modelo não encontrado.');
    const contrato = req.body?.contrato_id ? db.prepare('SELECT * FROM contratos WHERE id = ?').get(Number(req.body.contrato_id)) : null;
    const processoId = idNum(req.body?.processo_id) ?? contrato?.processo_id ?? null;
    exigirProcesso(req, processoId);
    const processo = processoId ? db.prepare('SELECT * FROM processos WHERE id = ?').get(processoId) : null;
    const clienteId = idNum(req.body?.cliente_id) ?? contrato?.cliente_id ?? processo?.cliente_id;
    const cliente = clienteId ? db.prepare('SELECT * FROM contatos WHERE id = ?').get(clienteId) : null;
    if (!cliente) falha(400, 'Escolha o cliente.');
    let buf;
    try { buf = preencherModelo(m.conteudo, montarDados(db, { cliente, processo, contrato, hoje: agora() })); } catch (e) { falha(400, `Não foi possível preencher o modelo: ${e.message}`); }
    const nome = `${m.nome} - ${cliente.nome}.docx`;
    const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    let documentoId = null;
    if (req.body?.salvar) documentoId = inserir('documentos', { processo_id: processoId, contato_id: cliente.id, nome, mime, tamanho: buf.length, conteudo: buf, enviado_por: req.usuario.id });
    registrarAuditoria(db, req, 'gerou_documento', 'modelo', m.id, { modelo: m.nome, cliente: cliente.nome, processo_id: processoId, documento_id: documentoId });
    res.setHeader('X-Documento-Id', String(documentoId ?? ''));
    enviarArquivo(res, nome, mime, buf);
  }));

  app.get('/api/contratos', (req, res) => {
    res.json(db.prepare(`SELECT k.*, c.nome AS cliente_nome, p.titulo AS processo_titulo FROM contratos k
      JOIN contatos c ON c.id = k.cliente_id LEFT JOIN processos p ON p.id = k.processo_id ORDER BY k.criado_em DESC`).all()
      .filter((k) => podeVerProcesso(db, req.usuario, k.processo_id)));
  });
  app.post('/api/contratos', h(async (req, res) => {
    const d = pick(req.body, ['cliente_id', 'processo_id', 'objeto', 'modalidade', 'valor', 'percentual_exito', 'parcelas', 'primeiro_vencimento', 'forma_pagamento', 'observacoes']);
    d.cliente_id = idNum(d.cliente_id);
    d.processo_id = idNum(d.processo_id);
    if (!d.cliente_id) falha(400, 'Escolha o cliente.');
    if (!['fixo', 'exito', 'misto'].includes(d.modalidade || 'fixo')) falha(400, 'Modalidade inválida.');
    exigirProcesso(req, d.processo_id);
    for (const k of ['valor', 'percentual_exito']) if (d[k] != null) d[k] = Number(String(d[k]).replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
    d.parcelas = Math.max(1, Number(d.parcelas) || 1);
    d.criado_por = req.usuario.id;
    const id = inserir('contratos', d);
    registrarAuditoria(db, req, 'criou', 'contrato', id, { cliente_id: d.cliente_id, valor: d.valor });
    res.json({ id, valor_extenso: valorPorExtenso(d.valor || 0) });
  }));
  app.delete('/api/contratos/:id', h(async (req, res) => {
    const k = db.prepare('SELECT * FROM contratos WHERE id = ?').get(Number(req.params.id));
    if (!k) falha(404, 'Contrato não encontrado.');
    exigirProcesso(req, k.processo_id);
    db.prepare('DELETE FROM contratos WHERE id = ?').run(k.id);
    registrarAuditoria(db, req, 'excluiu', 'contrato', k.id);
    res.json({ ok: true });
  }));
  app.get('/api/extenso', (req, res) => res.json({ extenso: valorPorExtenso(Number(String(req.query.valor || '0').replace(',', '.'))) }));

  // ---------------- Feriados ----------------
  app.get('/api/feriados', (req, res) => {
    const ano = Number(req.query.ano) || Number(agora().slice(0, 4));
    res.json({ nacionais: feriadosNacionais(ano), cadastrados: db.prepare('SELECT * FROM feriados ORDER BY data').all() });
  });
  app.post('/api/feriados', soChefe, h(async (req, res) => {
    const d = pick(req.body, ['data', 'descricao', 'abrangencia', 'uf', 'recorrente']);
    if (!dataValida(d.data) || !d.descricao) falha(400, 'Informe data e descrição.');
    d.recorrente = d.recorrente ? 1 : 0;
    if (d.uf) d.uf = String(d.uf).toUpperCase();
    const id = inserir('feriados', d);
    registrarAuditoria(db, req, 'criou', 'feriado', id, d);
    res.json({ id });
  }));
  app.delete('/api/feriados/:id', soChefe, h(async (req, res) => {
    db.prepare('DELETE FROM feriados WHERE id = ?').run(Number(req.params.id));
    registrarAuditoria(db, req, 'excluiu', 'feriado', Number(req.params.id));
    res.json({ ok: true });
  }));

  // ---------------- Auditoria e configurações ----------------
  app.get('/api/auditoria', soChefe, (req, res) => {
    const where = ['1=1'];
    const params = [];
    if (req.query.usuario) { where.push('usuario_id = ?'); params.push(Number(req.query.usuario)); }
    if (req.query.entidade) { where.push('entidade = ?'); params.push(req.query.entidade); }
    if (req.query.de) { where.push('date(criado_em) >= ?'); params.push(req.query.de); }
    if (req.query.ate) { where.push('date(criado_em) <= ?'); params.push(req.query.ate); }
    res.json(db.prepare(`SELECT * FROM auditoria WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT 500`).all(...params));
  });

  const CHAVES_CONFIG = ['escritorio_nome', 'escritorio_endereco', 'escritorio_cidade', 'escritorio_email', 'escritorio_telefone'];
  app.get('/api/config', (req, res) => {
    const c = Object.fromEntries(CHAVES_CONFIG.map((k) => [k, getConfig(db, k, '')]));
    c.smtp_configurado = smtpConfigurado();
    if (req.usuario.papel === 'chefe') c.emails = db.prepare('SELECT id, para, assunto, status, erro, criado_em FROM emails ORDER BY id DESC LIMIT 30').all();
    res.json(c);
  });
  app.put('/api/config', soChefe, h(async (req, res) => {
    for (const k of CHAVES_CONFIG) if (k in (req.body || {})) setConfig(db, k, req.body[k]);
    registrarAuditoria(db, req, 'alterou_configuracoes', 'config', null, pick(req.body, CHAVES_CONFIG));
    res.json({ ok: true });
  }));

  app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));

  // ---------------- App (PWA) ----------------
  app.use(express.static(PUBLIC, {
    setHeaders(res, caminho) {
      if (caminho.endsWith('sw.js') || caminho.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    },
  }));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(join(PUBLIC, 'index.html')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || (err.type === 'entity.too.large' ? 413 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ erro: status >= 500 && !err.status ? 'Erro interno. Tente novamente.' : err.message });
  });

  return app;
}
