// Lembretes por e-mail dos itens da agenda (SMTP configurado por variáveis de ambiente).
import nodemailer from 'nodemailer';
import { hojeISO } from './djen.js';
import { getConfig } from './db.js';

let transporte = null;
export function smtpConfigurado() {
  return !!process.env.SMTP_HOST;
}
function obterTransporte() {
  if (!smtpConfigurado()) return null;
  if (!transporte) {
    transporte = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true' || Number(process.env.SMTP_PORT) === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  }
  return transporte;
}

export async function enviarEmail(db, { para, assunto, texto }, { enviar } = {}) {
  const log = db.prepare('INSERT INTO emails (para, assunto, corpo, status, erro) VALUES (?, ?, ?, ?, ?)');
  const t = enviar ? { sendMail: enviar } : obterTransporte();
  if (!t) { log.run(para, assunto, texto, 'nao_enviado', 'SMTP não configurado'); return false; }
  try {
    await t.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to: para, subject: assunto, text: texto });
    log.run(para, assunto, texto, 'enviado', null);
    return true;
  } catch (e) {
    log.run(para, assunto, texto, 'erro', e.message);
    return false;
  }
}

const ROTULO = { prazo: 'Prazo', audiencia: 'Audiência', pericia: 'Perícia', tarefa: 'Tarefa', compromisso: 'Compromisso' };
const br = (iso) => String(iso).slice(0, 10).split('-').reverse().join('/');

// Envia os lembretes devidos: data do item - antecedência <= hoje, ainda pendente e não lembrado.
export async function enviarLembretes(db, { hoje = hojeISO(), enviar } = {}) {
  const itens = db.prepare(`SELECT e.*, u.email, u.nome AS resp_nome, p.numero AS proc_numero, p.titulo AS proc_titulo
    FROM eventos e JOIN usuarios u ON u.id = e.responsavel_id AND u.ativo = 1
    LEFT JOIN processos p ON p.id = e.processo_id
    WHERE e.status = 'pendente' AND e.lembrete_enviado_em IS NULL AND e.lembrete_dias IS NOT NULL AND e.lembrete_dias >= 0
      AND date(e.data, '-' || e.lembrete_dias || ' days') <= date(?) AND e.data >= date(?, '-1 day')`).all(hoje, hoje);
  const marcar = db.prepare("UPDATE eventos SET lembrete_enviado_em = datetime('now') WHERE id = ?");
  const escritorio = getConfig(db, 'escritorio_nome', 'Jurídico Fácil');
  let enviados = 0;
  for (const e of itens) {
    const linhas = [
      `Olá, ${e.resp_nome}.`, '',
      `${ROTULO[e.tipo] || 'Compromisso'}: ${e.titulo}`,
      `Data: ${br(e.data)}${e.hora ? ` às ${e.hora}` : ''}`,
      e.local ? `Local: ${e.local}` : null,
      e.proc_numero || e.proc_titulo ? `Processo: ${[e.proc_numero, e.proc_titulo].filter(Boolean).join(' — ')}` : null,
      e.descricao ? `\n${e.descricao}` : null,
      '', `— ${escritorio} · Jurídico Fácil`,
    ].filter((l) => l !== null);
    const ok = await enviarEmail(db, { para: e.email, assunto: `[Lembrete] ${ROTULO[e.tipo] || ''} ${br(e.data)} — ${e.titulo}`, texto: linhas.join('\n') }, { enviar });
    // Mesmo sem SMTP marca como processado, para não repetir o registro a cada hora.
    marcar.run(e.id);
    if (ok) enviados++;
  }
  return { devidos: itens.length, enviados };
}
