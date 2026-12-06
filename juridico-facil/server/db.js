// Banco de dados SQLite (módulo nativo node:sqlite, sem dependências externas).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  senha_hash TEXT NOT NULL,
  papel TEXT NOT NULL DEFAULT 'advogado' CHECK (papel IN ('chefe','advogado','equipe')),
  oab_numero TEXT,
  oab_uf TEXT,
  ativo INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessoes (
  token TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  expira_em TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS contatos (
  id INTEGER PRIMARY KEY,
  tipo TEXT NOT NULL DEFAULT 'PF' CHECK (tipo IN ('PF','PJ')),
  nome TEXT NOT NULL,
  cpf_cnpj TEXT, rg TEXT, nacionalidade TEXT, estado_civil TEXT, profissao TEXT,
  endereco TEXT, cidade TEXT, uf TEXT, cep TEXT,
  email TEXT, telefone TEXT, observacoes TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS processos (
  id INTEGER PRIMARY KEY,
  numero TEXT,
  numero_digitos TEXT,
  titulo TEXT NOT NULL,
  cliente_id INTEGER REFERENCES contatos(id) ON DELETE SET NULL,
  parte_contraria TEXT,
  tribunal TEXT, orgao TEXT, classe TEXT, assunto TEXT, area TEXT,
  uf TEXT,
  valor_causa REAL,
  situacao TEXT NOT NULL DEFAULT 'ativo',
  responsavel_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  confidencial INTEGER NOT NULL DEFAULT 0,
  observacoes TEXT,
  datajud_json TEXT,
  datajud_em TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_proc_num ON processos(numero_digitos);
CREATE TABLE IF NOT EXISTS processo_partes (
  id INTEGER PRIMARY KEY,
  processo_id INTEGER NOT NULL REFERENCES processos(id) ON DELETE CASCADE,
  contato_id INTEGER NOT NULL REFERENCES contatos(id) ON DELETE CASCADE,
  polo TEXT NOT NULL DEFAULT 'cliente'
);
CREATE TABLE IF NOT EXISTS processo_acesso (
  processo_id INTEGER NOT NULL REFERENCES processos(id) ON DELETE CASCADE,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  PRIMARY KEY (processo_id, usuario_id)
);
CREATE TABLE IF NOT EXISTS publicacoes (
  id INTEGER PRIMARY KEY,
  djen_id TEXT UNIQUE,
  advogado_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  oab TEXT,
  data_disponibilizacao TEXT,
  tribunal TEXT, orgao TEXT, tipo TEXT, classe TEXT,
  numero_processo TEXT,
  numero_digitos TEXT,
  texto TEXT,
  link TEXT,
  destinatarios TEXT,
  processo_id INTEGER REFERENCES processos(id) ON DELETE SET NULL,
  situacao TEXT NOT NULL DEFAULT 'nova',
  responsavel_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_pub_sit ON publicacoes(situacao);
CREATE TABLE IF NOT EXISTS eventos (
  id INTEGER PRIMARY KEY,
  tipo TEXT NOT NULL DEFAULT 'tarefa' CHECK (tipo IN ('prazo','audiencia','pericia','tarefa','compromisso')),
  titulo TEXT NOT NULL,
  descricao TEXT,
  processo_id INTEGER REFERENCES processos(id) ON DELETE CASCADE,
  publicacao_id INTEGER REFERENCES publicacoes(id) ON DELETE SET NULL,
  responsavel_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  data TEXT NOT NULL,
  hora TEXT,
  local TEXT,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','concluido','cancelado')),
  prazo_dias INTEGER,
  prazo_contagem TEXT,
  data_sugerida TEXT,
  memoria_calculo TEXT,
  conferido_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  conferido_em TEXT,
  lembrete_dias INTEGER DEFAULT 1,
  lembrete_enviado_em TEXT,
  criado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_ev_data ON eventos(data);
CREATE TABLE IF NOT EXISTS documentos (
  id INTEGER PRIMARY KEY,
  processo_id INTEGER REFERENCES processos(id) ON DELETE CASCADE,
  contato_id INTEGER REFERENCES contatos(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  mime TEXT,
  tamanho INTEGER,
  conteudo BLOB NOT NULL,
  enviado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS modelos (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  categoria TEXT NOT NULL DEFAULT 'outro',
  conteudo BLOB NOT NULL,
  criado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS contratos (
  id INTEGER PRIMARY KEY,
  cliente_id INTEGER NOT NULL REFERENCES contatos(id) ON DELETE CASCADE,
  processo_id INTEGER REFERENCES processos(id) ON DELETE SET NULL,
  objeto TEXT,
  modalidade TEXT NOT NULL DEFAULT 'fixo',
  valor REAL,
  percentual_exito REAL,
  parcelas INTEGER DEFAULT 1,
  primeiro_vencimento TEXT,
  forma_pagamento TEXT,
  observacoes TEXT,
  criado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS feriados (
  id INTEGER PRIMARY KEY,
  data TEXT NOT NULL,
  descricao TEXT NOT NULL,
  abrangencia TEXT NOT NULL DEFAULT 'municipal',
  uf TEXT,
  recorrente INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS auditoria (
  id INTEGER PRIMARY KEY,
  usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  usuario_nome TEXT,
  acao TEXT NOT NULL,
  entidade TEXT,
  entidade_id INTEGER,
  detalhes TEXT,
  ip TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_aud_data ON auditoria(criado_em);
CREATE TABLE IF NOT EXISTS emails (
  id INTEGER PRIMARY KEY,
  para TEXT, assunto TEXT, corpo TEXT,
  status TEXT, erro TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS config (
  chave TEXT PRIMARY KEY,
  valor TEXT
);
`;

export function abrirBanco(caminho) {
  if (caminho !== ':memory:') mkdirSync(dirname(caminho), { recursive: true });
  const db = new DatabaseSync(caminho);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  return db;
}

export function getConfig(db, chave, padrao = null) {
  const r = db.prepare('SELECT valor FROM config WHERE chave = ?').get(chave);
  return r ? r.valor : padrao;
}

export function setConfig(db, chave, valor) {
  db.prepare('INSERT INTO config (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor')
    .run(chave, valor == null ? null : String(valor));
}

export function soDigitos(s) {
  return String(s || '').replace(/\D/g, '');
}

// Formata 20 dígitos no padrão CNJ: NNNNNNN-DD.AAAA.J.TR.OOOO
export function formatarCNJ(s) {
  const d = soDigitos(s);
  if (d.length !== 20) return s || '';
  return `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13, 14)}.${d.slice(14, 16)}.${d.slice(16)}`;
}
