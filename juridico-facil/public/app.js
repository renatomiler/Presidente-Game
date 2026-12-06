// Jurídico Fácil — app (PWA) sem dependências externas.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const estado = { usuario: null, usuarios: [], escritorio: '' };
const ehChefe = () => estado.usuario?.papel === 'chefe';

// ---------------- Utilidades ----------------
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MES_CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
function hojeISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const br = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
function brHora(iso) {
  if (!iso) return '';
  const d = new Date(iso.includes('T') || iso.includes('Z') ? iso : `${iso.replace(' ', 'T')}Z`);
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function diasAte(iso) {
  const a = new Date(`${hojeISO()}T12:00:00`), b = new Date(`${iso}T12:00:00`);
  return Math.round((b - a) / 86400000);
}
function quando(iso) {
  const d = diasAte(iso);
  if (d === 0) return 'hoje';
  if (d === 1) return 'amanhã';
  if (d === -1) return 'ontem';
  if (d < 0) return `há ${-d} dias`;
  return `em ${d} dias`;
}
const moeda = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const tamanho = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

const SIT_PUB = { nova: 'Nova', em_analise: 'Em análise', prazo_lancado: 'Prazo lançado', sem_providencia: 'Sem providência', arquivada: 'Arquivada' };
const TIPOS = { prazo: 'Prazo', audiencia: 'Audiência', pericia: 'Perícia', tarefa: 'Tarefa', compromisso: 'Compromisso' };
const PAPEIS = { chefe: 'Chefe', advogado: 'Advogado(a)', equipe: 'Equipe' };
const SIT_PROC = { ativo: 'Ativo', suspenso: 'Suspenso', encerrado: 'Encerrado', arquivado: 'Arquivado' };
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SE SP TO'.split(' ');

// ---------------- Ícones ----------------
const ic = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONE = {
  inicio: ic('<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'),
  pub: ic('<path d="M5 4h11l3 3v13H5z"/><path d="M8 9h8M8 13h8M8 17h5"/>'),
  agenda: ic('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  proc: ic('<path d="M12 3v18M5 7h14"/><path d="M5 7 2 14a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/><path d="M8 21h8"/>'),
  contatos: ic('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>'),
  modelos: ic('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="m9 15 2 2 4-4"/>'),
  equipe: ic('<circle cx="12" cy="7" r="3"/><path d="M6 20a6 6 0 0 1 12 0"/><circle cx="4.5" cy="10" r="2"/><circle cx="19.5" cy="10" r="2"/>'),
  feriados: ic('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="m12 13 1 2 2 .3-1.5 1.4.4 2.1-1.9-1-1.9 1 .4-2.1L9 15.3l2-.3z"/>'),
  auditoria: ic('<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>'),
  config: ic('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  perfil: ic('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  mais: ic('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'),
  busca: ic('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  mais1: ic('<path d="M12 5v14M5 12h14"/>'),
  baixar: ic('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  sair: ic('<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>'),
  atualizar: ic('<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>'),
  voltar: ic('<path d="m15 5-7 7 7 7"/>'),
};
const LOGO = `<svg class="logo" viewBox="0 0 512 512"><defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1c27a"/><stop offset="1" stop-color="#b97f30"/></linearGradient></defs><rect width="512" height="512" rx="112" fill="#4a2c20"/><rect x="120" y="112" width="272" height="22" rx="4" fill="url(#lg)"/><path d="M226 134h44v196c0 52-30 82-86 82-24 0-44-5-60-14l12-38c12 7 26 11 42 11 32 0 48-16 48-50z" fill="url(#lg)"/><path d="M296 134h104v36h-62v70h52v34h-52v110h-42z" fill="url(#lg)"/><rect x="120" y="398" width="272" height="14" rx="4" fill="url(#lg)" opacity=".85"/></svg>`;

// ---------------- API ----------------
async function api(metodo, rota, corpo, { bruto = false } = {}) {
  const r = await fetch(rota, {
    method: metodo,
    headers: corpo ? { 'content-type': 'application/json' } : {},
    body: corpo ? JSON.stringify(corpo) : undefined,
    credentials: 'same-origin',
  });
  if (r.status === 401 && !rota.endsWith('/login')) { estado.usuario = null; telaEntrada(); throw new Error('Sessão expirada. Entre novamente.'); }
  if (bruto && r.ok) return r;
  const tipo = r.headers.get('content-type') || '';
  const dados = tipo.includes('json') ? await r.json() : null;
  if (!r.ok) throw new Error(dados?.erro || `Erro ${r.status}`);
  return dados;
}

let avisoTimer;
function aviso(msg, erro = false) {
  $('.aviso')?.remove();
  const el = document.createElement('div');
  el.className = `aviso${erro ? ' erro' : ''}`;
  el.textContent = msg;
  document.body.append(el);
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => el.remove(), erro ? 6000 : 3200);
}
const tentar = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { aviso(e.message, true); } };

function folha({ titulo, corpo, rodape = '', larga = false }) {
  const fundo = document.createElement('div');
  fundo.className = 'fundo';
  fundo.innerHTML = `<div class="folha${larga ? ' larga' : ''}" role="dialog" aria-modal="true" aria-label="${esc(titulo)}">
    <header><h2>${esc(titulo)}</h2><button class="fechar" aria-label="Fechar">✕</button></header>
    <div class="conteudo">${corpo}</div>${rodape ? `<footer>${rodape}</footer>` : ''}</div>`;
  const fechar = () => { fundo.remove(); document.removeEventListener('keydown', tecla); };
  const tecla = (e) => { if (e.key === 'Escape') fechar(); };
  document.addEventListener('keydown', tecla);
  fundo.addEventListener('click', (e) => { if (e.target === fundo) fechar(); });
  $('.fechar', fundo).onclick = fechar;
  document.body.append(fundo);
  return { el: fundo, fechar };
}

function dadosForm(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else o[el.name] = el.value.trim() === '' ? null : el.value.trim();
  }
  return o;
}

function arquivoBase64(arquivo) {
  return new Promise((ok, erro) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1]);
    r.onerror = () => erro(new Error('Não foi possível ler o arquivo.'));
    r.readAsDataURL(arquivo);
  });
}

async function baixar(metodo, rota, corpo) {
  const r = await api(metodo, rota, corpo, { bruto: true });
  const disp = r.headers.get('content-disposition') || '';
  const m = disp.match(/filename\*=UTF-8''([^;]+)/);
  const nome = m ? decodeURIComponent(m[1]) : 'documento';
  const blob = await r.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  a.style.display = 'none';
  document.body.append(a); a.click();
  setTimeout(() => a.remove(), 1000);
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return r;
}

const opcoes = (lista, sel, vazio) => (vazio !== undefined ? `<option value="">${esc(vazio)}</option>` : '')
  + lista.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(sel ?? '') ? ' selected' : ''}>${esc(t)}</option>`).join('');
const opcoesUsuarios = (sel, vazio = 'Sem responsável') => opcoes(estado.usuarios.filter((u) => u.ativo || String(u.id) === String(sel)).map((u) => [u.id, u.nome]), sel, vazio);
const opcoesUF = (sel) => opcoes(UFS.map((u) => [u, u]), sel, '—');

async function carregarUsuarios() { estado.usuarios = await api('GET', '/api/usuarios'); }
let cacheProcessos = null;
async function listaProcessos() { cacheProcessos ||= await api('GET', '/api/processos'); return cacheProcessos; }
let cacheContatos = null;
async function listaContatos() { cacheContatos ||= await api('GET', '/api/contatos'); return cacheContatos; }
const limparCaches = () => { cacheProcessos = null; cacheContatos = null; };

// ---------------- Entrada / configuração inicial ----------------
async function iniciar() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  let e;
  try { e = await api('GET', '/api/estado'); } catch { $('#app').innerHTML = '<div class="carregando">Sem conexão com o servidor. Tente novamente.</div>'; return; }
  estado.escritorio = e.escritorio;
  if (!e.configurado) return telaConfiguracao();
  if (!e.usuario) return telaEntrada();
  estado.usuario = e.usuario;
  await carregarUsuarios();
  montarLayout();
  rotear();
}

function telaEntrada() {
  $('#app').innerHTML = `<div class="entrada"><div class="caixa">
    <div class="marca-grande">${LOGO}<h1>Jurídico Fácil</h1><p>Tecnologia que impulsiona seu escritório</p></div>
    <form class="cartao" id="f-entrar">
      ${estado.escritorio ? `<p class="suave pequeno" style="margin-top:0">${esc(estado.escritorio)}</p>` : ''}
      <label class="campo"><span>E-mail</span><input type="email" name="email" autocomplete="username" required></label>
      <label class="campo"><span>Senha</span><input type="password" name="senha" autocomplete="current-password" required></label>
      <button class="btn primario" style="width:100%">Entrar</button>
    </form></div></div>`;
  $('#f-entrar').onsubmit = tentar(async (ev) => {
    ev.preventDefault();
    await api('POST', '/api/login', dadosForm(ev.target));
    location.hash = '#/inicio';
    iniciar();
  });
}

function telaConfiguracao() {
  $('#app').innerHTML = `<div class="entrada"><div class="caixa">
    <div class="marca-grande">${LOGO}<h1>Jurídico Fácil</h1><p>Configuração do escritório</p></div>
    <form class="cartao" id="f-setup">
      <p class="suave pequeno" style="margin-top:0">Crie o acesso do chefe do escritório. Depois você cadastra a equipe.</p>
      <label class="campo"><span>Nome do escritório</span><input type="text" name="escritorio" required></label>
      <label class="campo"><span>Seu nome</span><input type="text" name="nome" required></label>
      <label class="campo"><span>E-mail</span><input type="email" name="email" required></label>
      <label class="campo"><span>Senha (mín. 8 caracteres)</span><input type="password" name="senha" minlength="8" required autocomplete="new-password"></label>
      <div class="grade g2"><label class="campo"><span>Nº da OAB</span><input type="text" name="oab_numero" inputmode="numeric"></label>
      <label class="campo"><span>UF da OAB</span><select name="oab_uf">${opcoesUF('')}</select></label></div>
      <p class="ajuda" style="margin-top:-4px">A OAB é usada para buscar as suas publicações no DJEN.</p>
      <button class="btn primario mt" style="width:100%">Criar escritório</button>
    </form></div></div>`;
  $('#f-setup').onsubmit = tentar(async (ev) => {
    ev.preventDefault();
    await api('POST', '/api/setup', dadosForm(ev.target));
    location.hash = '#/inicio';
    iniciar();
  });
}

// ---------------- Layout e rotas ----------------
const MENU = [
  ['inicio', 'Início', 'inicio'],
  ['publicacoes', 'Publicações', 'pub'],
  ['agenda', 'Agenda e prazos', 'agenda'],
  ['processos', 'Processos', 'proc'],
  ['contatos', 'Contatos', 'contatos'],
  ['modelos', 'Modelos e contratos', 'modelos'],
];
const MENU_ESCRITORIO = [
  ['equipe', 'Equipe', 'equipe', true],
  ['feriados', 'Feriados', 'feriados', false],
  ['auditoria', 'Auditoria', 'auditoria', true],
  ['escritorio', 'Escritório', 'config', true],
  ['perfil', 'Meu perfil', 'perfil', false],
];

function montarLayout() {
  const u = estado.usuario;
  const links = (lista) => lista.filter((m) => !m[3] || ehChefe()).map(([r, t, i]) => `<a href="#/${r}" data-r="${r}">${ICONE[i]}<span>${t}</span></a>`).join('');
  $('#app').innerHTML = `
    <aside class="lateral">
      <div class="marca">${LOGO}<div><b>Jurídico Fácil</b><small>${esc(estado.escritorio || 'Gestão jurídica')}</small></div></div>
      <nav class="nav">${links(MENU)}<div class="grupo">Escritório</div>${links(MENU_ESCRITORIO)}</nav>
      <div class="rodape"><b>${esc(u.nome)}</b>${PAPEIS[u.papel]}${u.oab_numero ? ` · OAB ${esc(u.oab_numero)}/${esc(u.oab_uf)}` : ''}
        <div><a href="#" id="sair" style="color:#f1c27a">Sair</a></div></div>
    </aside>
    <main id="tela"></main>
    <nav class="barra-baixo">
      <a href="#/inicio" data-r="inicio">${ICONE.inicio}Início</a>
      <a href="#/publicacoes" data-r="publicacoes">${ICONE.pub}Publicações</a>
      <a href="#/agenda" data-r="agenda">${ICONE.agenda}Agenda</a>
      <a href="#/processos" data-r="processos">${ICONE.proc}Processos</a>
      <a href="#/mais" data-r="mais">${ICONE.mais}Mais</a>
    </nav>`;
  $('#sair').onclick = (e) => { e.preventDefault(); sair(); };
}
async function sair() {
  await api('POST', '/api/logout').catch(() => {});
  estado.usuario = null;
  limparCaches();
  location.hash = '';
  telaEntrada();
}

function lerRota() {
  const [caminho, qs] = (location.hash.slice(2) || 'inicio').split('?');
  const partes = caminho.split('/');
  return { nome: partes[0] || 'inicio', id: partes[1], q: new URLSearchParams(qs || '') };
}
const TELAS = {};
async function rotear() {
  if (!estado.usuario) return;
  const r = lerRota();
  const principal = r.nome;
  const marcado = ['contatos', 'modelos', 'equipe', 'feriados', 'auditoria', 'escritorio', 'perfil'].includes(principal) ? 'mais' : principal;
  $$('[data-r]').forEach((a) => a.classList.toggle('ativo', a.dataset.r === principal || (a.closest('.barra-baixo') && a.dataset.r === marcado)));
  const tela = $('#tela');
  if (!tela) return;
  tela.innerHTML = '<div class="carregando"><span class="giro"></span></div>';
  window.scrollTo(0, 0);
  const fn = TELAS[principal] || TELAS.inicio;
  try { await fn(tela, r); } catch (e) { tela.innerHTML = `<div class="cartao vazio">${esc(e.message)}</div>`; }
}
window.addEventListener('hashchange', rotear);
const recarregar = () => rotear();

const etq = (cls, txt) => `<span class="etq ${esc(cls)}">${esc(txt)}</span>`;
function dataBloco(iso, atrasado) {
  const [, m, d] = iso.split('-');
  return `<div class="data-bloco${atrasado ? ' atrasado' : ''}"><b>${Number(d)}</b><span>${MES_CURTO[Number(m) - 1]}</span></div>`;
}
function itemEvento(e) {
  const atrasado = e.status === 'pendente' && e.data < hojeISO();
  const tags = [etq(e.tipo, TIPOS[e.tipo])];
  if (atrasado) tags.push(etq('atrasado', 'Atrasado'));
  if (e.status !== 'pendente') tags.push(etq(e.status, e.status === 'concluido' ? 'Concluído' : 'Cancelado'));
  if (e.tipo === 'prazo' && e.status === 'pendente' && !e.conferido_em) tags.push(etq('conferir', 'A conferir'));
  return `<li><div class="item" data-ev="${e.id}">${dataBloco(e.data, atrasado)}
    <div class="corpo"><span class="titulo">${esc(e.titulo)}</span>
      <span class="sub">${[e.hora, quando(e.data), e.processo_titulo || e.processo_numero, e.responsavel_nome].filter(Boolean).map(esc).join(' · ')}</span>
      <div class="acoes" style="margin-top:4px">${tags.join('')}</div></div></div></li>`;
}
function ligarEventos(raiz, aoMudar) {
  $$('[data-ev]', raiz).forEach((el) => { el.onclick = tentar(async () => abrirEvento({ id: Number(el.dataset.ev), aoSalvar: aoMudar })); });
}
function itemPublicacao(p) {
  return `<li><a class="item" href="#/publicacoes/${p.id}">
    <div class="corpo"><span class="titulo">${esc(p.numero_processo || 'Sem número')} ${p.processo_titulo ? `<span class="suave">· ${esc(p.processo_titulo)}</span>` : ''}</span>
    <span class="sub">${esc([br(p.data_disponibilizacao), p.tribunal, p.tipo, p.orgao].filter(Boolean).join(' · '))}</span>
    <span class="resumo">${esc(p.resumo || '')}</span></div>
    <div class="lado">${etq(p.situacao, SIT_PUB[p.situacao] || p.situacao)}${p.responsavel_nome ? `<span class="suave pequeno">${esc(p.responsavel_nome)}</span>` : '<span class="etq atrasado">Sem responsável</span>'}</div></a></li>`;
}

// ---------------- Início ----------------
TELAS.inicio = async (tela) => {
  const d = await api('GET', '/api/inicio');
  const u = estado.usuario;
  const h = new Date().getHours();
  const saud = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const [a, m, dia] = d.hoje.split('-');
  const proximos = d.eventos.filter((e) => e.data >= d.hoje).length;
  const djen = d.djen.resultado;
  tela.innerHTML = `
    <div class="topo"><div style="flex:1"><h1>${saud}, ${esc(u.nome.split(' ')[0])}</h1>
      <div class="suave">${Number(dia)} de ${MESES[Number(m) - 1]} de ${a}</div></div>
      <button class="btn" id="buscar">${ICONE.atualizar} Buscar publicações</button></div>
    ${d.sem_oab ? `<div class="cartao memoria">Cadastre sua OAB em <a href="#/perfil">Meu perfil</a>${ehChefe() ? ' ou em <a href="#/equipe">Equipe</a>' : ' (peça ao chefe do escritório)'} para receber suas publicações do DJEN.</div>` : ''}
    <div class="grade g4" style="margin-bottom:14px">
      <a class="numero ouro" href="#/publicacoes?resp=eu&sit=pendentes"><b>${d.publicacoes.length}</b><span>Publicações para você</span></a>
      <a class="numero${d.a_conferir ? ' ouro' : ''}" href="#/agenda?conferir=1"><b>${d.a_conferir}</b><span>Prazos a conferir</span></a>
      <a class="numero${d.atrasados ? ' alerta' : ''}" href="#/agenda?lista=1"><b>${d.atrasados}</b><span>Atrasados</span></a>
      <a class="numero" href="#/agenda?lista=1"><b>${proximos}</b><span>Próximos 15 dias</span></a>
    </div>
    <div class="grade g2">
      <section class="cartao"><h2>Sua agenda <a class="acao" href="#/agenda">Ver agenda</a></h2>
        ${d.eventos.length ? `<ul class="lista" id="ev-inicio">${d.eventos.map(itemEvento).join('')}</ul>` : '<div class="vazio">Nada pendente nos próximos 15 dias.</div>'}</section>
      <section class="cartao"><h2>Suas publicações <a class="acao" href="#/publicacoes?resp=eu&sit=pendentes">Ver todas</a></h2>
        ${d.publicacoes.length ? `<ul class="lista">${d.publicacoes.map((p) => itemPublicacao({ ...p, responsavel_nome: u.nome })).join('')}</ul>` : '<div class="vazio">Nenhuma publicação pendente com você.</div>'}</section>
    </div>
    ${d.equipe ? `<section class="cartao"><h2>Equipe${d.sem_responsavel ? ` <a class="acao" href="#/publicacoes?resp=nenhum&sit=pendentes">${d.sem_responsavel} publicação(ões) sem responsável</a>` : ''}</h2>
      <div class="rolar"><table class="tabela"><thead><tr><th>Pessoa</th><th class="num">Publicações pendentes</th><th class="num">Prazos na semana</th><th class="num">A conferir</th><th class="num">Atrasados</th></tr></thead><tbody>
      ${d.equipe.map((p) => `<tr><td><b>${esc(p.nome)}</b><div class="suave pequeno">${PAPEIS[p.papel]}</div></td>
        <td class="num"><a href="#/publicacoes?resp=${p.id}&sit=pendentes">${p.publicacoes_pendentes}</a></td>
        <td class="num"><a href="#/agenda?resp=${p.id}&lista=1">${p.prazos_semana}</a></td>
        <td class="num">${p.a_conferir}</td>
        <td class="num">${p.atrasados ? `<span class="etq atrasado">${p.atrasados}</span>` : '0'}</td></tr>`).join('')}
      </tbody></table></div></section>` : ''}
    <p class="suave pequeno">${d.djen.buscando ? '<span class="giro" style="width:14px;height:14px"></span> Buscando publicações no DJEN…' : d.djen.ultima
      ? `Última busca no DJEN: ${brHora(d.djen.ultima)}${djen ? ` — ${djen.novas} nova(s), ${djen.advogados} advogado(s) consultado(s)` : ''}.` : 'A busca no DJEN roda na primeira entrada da equipe no dia.'}
      ${djen?.erros?.length ? `<br><span style="color:var(--vermelho)">Falhas: ${djen.erros.map(esc).join(' · ')}</span>` : ''}</p>`;
  ligarEventos(tela, recarregar);
  $('#buscar').onclick = tentar(async (ev) => {
    ev.currentTarget.disabled = true;
    ev.currentTarget.innerHTML = '<span class="giro" style="width:16px;height:16px"></span> Buscando…';
    const r = await api('POST', '/api/publicacoes/buscar');
    aviso(r.erros?.length ? `Busca concluída com falhas: ${r.erros[0]}` : `Busca concluída: ${r.novas} publicação(ões) nova(s).`, !!r.erros?.length);
    recarregar();
  });
  if (d.djen.buscando) setTimeout(() => { if (lerRota().nome === 'inicio') recarregar(); }, 5000);
};

// ---------------- Publicações ----------------
TELAS.publicacoes = async (tela, r) => {
  if (r.id) return telaPublicacao(tela, Number(r.id));
  const sit = r.q.get('sit') ?? 'pendentes';
  const resp = r.q.get('resp') ?? (estado.usuario.papel === 'chefe' ? '' : 'eu');
  const busca = r.q.get('q') || '';
  const params = new URLSearchParams();
  if (sit) params.set('situacao', sit);
  if (resp) params.set('responsavel', resp);
  if (busca) params.set('q', busca);
  const lista = await api('GET', `/api/publicacoes?${params}`);
  const nav = (mudar) => {
    const q = new URLSearchParams({ sit, resp, q: busca, ...mudar });
    location.hash = `#/publicacoes?${q}`;
  };
  const chipsSit = [['pendentes', 'Pendentes'], ...Object.entries(SIT_PUB), ['', 'Todas']];
  tela.innerHTML = `
    <div class="topo"><h1>Publicações</h1><button class="btn" id="buscar">${ICONE.atualizar} Buscar no DJEN</button></div>
    <div class="filtros"><div class="chips">${chipsSit.map(([v, t]) => `<button class="chip${v === sit ? ' ativo' : ''}" data-sit="${v}">${t}</button>`).join('')}</div></div>
    <div class="filtros">
      <select id="resp" style="max-width:240px">${opcoes([['eu', 'Minhas'], ['', 'Toda a equipe'], ['nenhum', 'Sem responsável'], ...estado.usuarios.map((u) => [u.id, u.nome])], resp)}</select>
      <input type="search" class="busca" id="q" placeholder="Buscar por número, texto, vara…" value="${esc(busca)}">
    </div>
    <section class="cartao">${lista.length ? `<ul class="lista">${lista.map(itemPublicacao).join('')}</ul>` : '<div class="vazio">Nenhuma publicação encontrada com esses filtros.</div>'}</section>`;
  $$('[data-sit]', tela).forEach((b) => { b.onclick = () => nav({ sit: b.dataset.sit }); });
  $('#resp').onchange = (e) => nav({ resp: e.target.value });
  $('#q').onkeydown = (e) => { if (e.key === 'Enter') nav({ q: e.target.value }); };
  $('#buscar').onclick = tentar(async (ev) => {
    ev.currentTarget.disabled = true;
    const r2 = await api('POST', '/api/publicacoes/buscar');
    aviso(r2.erros?.length ? `Falhas: ${r2.erros[0]}` : `${r2.novas} publicação(ões) nova(s).`, !!r2.erros?.length);
    recarregar();
  });
};

async function telaPublicacao(tela, id) {
  const p = await api('GET', `/api/publicacoes/${id}`);
  const processos = await listaProcessos();
  tela.innerHTML = `
    <button class="voltar" onclick="history.back()">${ICONE.voltar} Publicações</button>
    <div class="topo"><h1>${esc(p.numero_processo || 'Publicação')}</h1>${etq(p.situacao, SIT_PUB[p.situacao])}</div>
    <div class="grade g2">
      <section class="cartao">
        <dl class="dados">
          <dt>Disponibilização</dt><dd>${br(p.data_disponibilizacao)}</dd>
          <dt>Tribunal</dt><dd>${esc(p.tribunal || '—')}</dd>
          <dt>Órgão</dt><dd>${esc(p.orgao || '—')}</dd>
          <dt>Tipo</dt><dd>${esc(p.tipo || '—')}${p.classe ? ` · ${esc(p.classe)}` : ''}</dd>
          <dt>OAB</dt><dd>${esc(p.oab || '—')}</dd>
          ${p.destinatarios ? `<dt>Destinatários</dt><dd style="white-space:pre-line">${esc(p.destinatarios)}</dd>` : ''}
        </dl>
        ${p.link ? `<p><a href="${esc(p.link)}" target="_blank" rel="noopener">Abrir inteiro teor ↗</a></p>` : ''}
      </section>
      <section class="cartao">
        <label class="campo"><span>Situação</span><select id="sit">${opcoes(Object.entries(SIT_PUB), p.situacao)}</select></label>
        <label class="campo"><span>Responsável</span><select id="resp">${opcoesUsuarios(p.responsavel_id)}</select></label>
        <label class="campo"><span>Processo</span><select id="proc">${opcoes(processos.map((x) => [x.id, `${x.titulo}${x.numero ? ` — ${x.numero}` : ''}`]), p.processo_id, 'Não vinculado')}</select></label>
        ${!p.processo_id ? `<button class="btn pequeno" id="criar-proc">${ICONE.mais1} Cadastrar processo com este número</button>` : `<a class="btn pequeno" href="#/processos/${p.processo_id}">Abrir processo</a>`}
      </section>
    </div>
    <section class="cartao"><h2>Teor</h2><div class="texto-pub">${esc(p.texto || 'Sem texto.')}</div></section>
    <section class="cartao"><h2>Prazos e atividades desta publicação</h2>
      ${p.eventos.length ? `<ul class="lista">${p.eventos.map((e) => itemEvento({ ...e, processo_titulo: null })).join('')}</ul>` : '<div class="vazio">Nenhum prazo lançado ainda.</div>'}
      <div class="acoes mt">
        <button class="btn primario" id="prazo">${ICONE.agenda} Lançar prazo</button>
        <button class="btn" id="outro">${ICONE.mais1} Audiência, perícia ou tarefa</button>
        <button class="btn" id="sem">Marcar sem providência</button>
      </div></section>`;
  const salvar = tentar(async (dados) => { await api('PUT', `/api/publicacoes/${id}`, dados); aviso('Publicação atualizada.'); recarregar(); });
  $('#sit').onchange = (e) => salvar({ situacao: e.target.value });
  $('#resp').onchange = (e) => salvar({ responsavel_id: e.target.value || null });
  $('#proc').onchange = (e) => salvar({ processo_id: e.target.value || null });
  $('#sem').onclick = () => salvar({ situacao: 'sem_providencia' });
  if ($('#criar-proc')) $('#criar-proc').onclick = () => abrirProcesso({ preset: { numero: p.numero_processo, tribunal: p.tribunal, orgao: p.orgao, classe: p.classe, responsavel_id: p.responsavel_id }, aoSalvar: async (novoId) => { await api('PUT', `/api/publicacoes/${id}`, { processo_id: novoId }); recarregar(); } });
  ligarEventos(tela, recarregar);
  const base = { processo_id: p.processo_id, publicacao_id: p.id, responsavel_id: p.responsavel_id };
  $('#prazo').onclick = () => abrirEvento({ preset: { ...base, tipo: 'prazo', titulo: `Prazo — ${p.tipo || 'intimação'}${p.numero_processo ? ` (${p.numero_processo})` : ''}`, marco_data: p.data_disponibilizacao, uf: p.processo_uf }, aoSalvar: recarregar });
  $('#outro').onclick = () => abrirEvento({ preset: { ...base, tipo: 'audiencia', titulo: '' }, aoSalvar: recarregar });
  if (p.situacao === 'nova') api('PUT', `/api/publicacoes/${id}`, { situacao: 'em_analise' }).then(() => { $('#sit').value = 'em_analise'; }).catch(() => {});
}

// ---------------- Evento (prazo, audiência, perícia, tarefa) ----------------
async function abrirEvento({ id, preset = {}, aoSalvar }) {
  const e = id ? await api('GET', `/api/eventos/${id}`) : null;
  const ev = e || { tipo: 'tarefa', lembrete_dias: 1, responsavel_id: estado.usuario.id, ...preset };
  const processos = await listaProcessos();
  const marcoData = preset.marco_data || hojeISO();
  const { el, fechar } = folha({
    titulo: id ? `${TIPOS[ev.tipo]}: ${ev.titulo}` : 'Novo item na agenda',
    larga: true,
    corpo: `<form id="f-ev">
      <div class="grade g2">
        <label class="campo"><span>Tipo</span><select name="tipo">${opcoes(Object.entries(TIPOS), ev.tipo)}</select></label>
        <label class="campo"><span>Responsável</span><select name="responsavel_id">${opcoesUsuarios(ev.responsavel_id)}</select></label>
      </div>
      <label class="campo"><span>Título</span><input type="text" name="titulo" value="${esc(ev.titulo || '')}" required placeholder="Ex.: Contestação, Audiência de conciliação"></label>
      <section id="calc" class="cartao" style="background:#fffaf2">
        <h3>Contagem do prazo</h3>
        <div class="grade g3">
          <label class="campo"><span>A partir de</span><select id="c-marco"><option value="disponibilizacao">Disponibilização no DJEN</option><option value="ciencia">Ciência / intimação pessoal</option></select></label>
          <label class="campo"><span>Data</span><input type="date" id="c-data" value="${esc(marcoData)}"></label>
          <label class="campo"><span>Dias</span><input type="number" id="c-dias" min="1" max="3650" value="${esc(ev.prazo_dias || 15)}" inputmode="numeric"></label>
          <label class="campo"><span>Contagem</span><select id="c-cont">${opcoes([['uteis', 'Dias úteis (CPC art. 219)'], ['corridos', 'Dias corridos']], ev.prazo_contagem || 'uteis')}</select></label>
          <label class="campo"><span>UF (feriados locais)</span><select id="c-uf">${opcoesUF(preset.uf || ev.processo_uf || '')}</select></label>
          <label class="check" style="margin-top:26px"><input type="checkbox" id="c-dobro"> Prazo em dobro</label>
        </div>
        <div id="c-res"></div>
      </section>
      <div class="grade g3">
        <label class="campo"><span id="rot-data">Data</span><input type="date" name="data" value="${esc(ev.data || '')}" required></label>
        <label class="campo"><span>Hora</span><input type="time" name="hora" value="${esc(ev.hora || '')}"></label>
        <label class="campo"><span>Lembrete por e-mail</span><select name="lembrete_dias">${opcoes([['', 'Sem lembrete'], [0, 'No dia'], [1, '1 dia antes'], [2, '2 dias antes'], [3, '3 dias antes'], [5, '5 dias antes'], [7, '7 dias antes']], ev.lembrete_dias ?? '')}</select></label>
      </div>
      <div class="grade g2">
        <label class="campo"><span>Processo</span><select name="processo_id">${opcoes(processos.map((x) => [x.id, `${x.titulo}${x.numero ? ` — ${x.numero}` : ''}`]), ev.processo_id, 'Sem processo')}</select></label>
        <label class="campo"><span>Local</span><input type="text" name="local" value="${esc(ev.local || '')}" placeholder="Fórum, sala, link da videochamada"></label>
      </div>
      <label class="campo"><span>Descrição</span><textarea name="descricao">${esc(ev.descricao || '')}</textarea></label>
      ${ev.data_sugerida ? `<p class="suave pequeno">Data sugerida pelo sistema: <b>${br(ev.data_sugerida)}</b>${ev.conferido_em ? ` · conferido por ${esc(ev.conferido_nome || '')} em ${brHora(ev.conferido_em)}` : ''}</p>` : ''}
      ${ev.memoria_calculo ? `<details><summary class="pequeno">Memória do cálculo salvo</summary><div class="memoria mt"><ol>${ev.memoria_calculo.split('\n').map((l) => `<li>${esc(l)}</li>`).join('')}</ol></div></details>` : ''}
      <label class="check mt" id="conf-box"><input type="checkbox" name="conferido" ${ev.conferido_em ? 'checked disabled' : ''}> <span>Conferi a contagem e confirmo a data final do prazo</span></label>
    </form>`,
    rodape: `${id ? `<button class="btn perigo" id="ev-excluir">Excluir</button>${ev.status === 'pendente' ? '<button class="btn" id="ev-concluir">Marcar concluído</button>' : '<button class="btn" id="ev-reabrir">Reabrir</button>'}<span class="direita"></span>` : ''}
      <button class="btn" id="ev-cancelar">Cancelar</button><button class="btn primario" id="ev-salvar">Salvar</button>`,
  });
  const f = $('#f-ev', el);
  let ultimoCalculo = null;
  const ajustarTipo = () => {
    const prazo = f.tipo.value === 'prazo';
    $('#calc', el).classList.toggle('oculto', !prazo || (!!id && !!ev.data && !preset.recalcular && !$('#calc', el).dataset.aberto));
    $('#conf-box', el).classList.toggle('oculto', !prazo);
    $('#rot-data', el).textContent = prazo ? 'Data final do prazo' : 'Data';
  };
  if (id && ev.tipo === 'prazo') {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn pequeno'; b.textContent = 'Recalcular prazo';
    b.onclick = () => { $('#calc', el).dataset.aberto = '1'; ajustarTipo(); calcular(); b.remove(); };
    $('#conf-box', el).before(b);
  }
  const calcular = async () => {
    const corpo = { marco: $('#c-marco', el).value, data: $('#c-data', el).value, dias: $('#c-dias', el).value, contagem: $('#c-cont', el).value, dobro: $('#c-dobro', el).checked, uf: $('#c-uf', el).value || null };
    if (!corpo.data || !corpo.dias) return;
    try {
      const r = await api('POST', '/api/prazos/calcular', corpo);
      ultimoCalculo = { ...r, contagem: corpo.contagem, diasInformados: Number(corpo.dias) };
      $('#c-res', el).innerHTML = `<div class="memoria"><div class="acoes" style="justify-content:space-between"><div><div class="suave pequeno">Data final sugerida</div><div class="data-final">${br(r.final)}</div></div>
        <button type="button" class="btn escuro" id="usar">Usar esta data</button></div>
        <ol class="mt">${r.memoria.map((l) => `<li>${esc(l)}</li>`).join('')}</ol></div>`;
      $('#usar', el).onclick = () => { f.data.value = r.final; aviso('Data aplicada. Confira antes de salvar.'); };
      if (!f.data.value || !id) f.data.value = r.final;
    } catch (e2) { $('#c-res', el).innerHTML = `<div class="memoria" style="color:var(--vermelho)">${esc(e2.message)}</div>`; }
  };
  $$('#calc input, #calc select', el).forEach((i) => { i.onchange = calcular; });
  f.tipo.onchange = () => { ajustarTipo(); if (f.tipo.value === 'prazo') calcular(); };
  ajustarTipo();
  if (!id && ev.tipo === 'prazo') calcular();

  $('#ev-cancelar', el).onclick = fechar;
  $('#ev-salvar', el).onclick = tentar(async () => {
    if (!f.reportValidity()) return;
    const d = dadosForm(f);
    if (d.tipo === 'prazo' && ultimoCalculo && !$('#calc', el).classList.contains('oculto')) {
      d.data_sugerida = ultimoCalculo.final;
      d.memoria_calculo = ultimoCalculo.memoria;
      d.prazo_dias = ultimoCalculo.diasInformados;
      d.prazo_contagem = ultimoCalculo.contagem;
    }
    if (!id) { d.publicacao_id = preset.publicacao_id || null; }
    if (d.tipo === 'prazo' && !d.conferido && !ev.conferido_em && !confirm('O prazo ficará marcado como "a conferir". Salvar assim mesmo?')) return;
    if (id) await api('PUT', `/api/eventos/${id}`, d); else await api('POST', '/api/eventos', d);
    fechar();
    aviso(d.tipo === 'prazo' ? (d.conferido ? 'Prazo salvo e conferido.' : 'Prazo salvo para conferência.') : 'Item salvo na agenda.');
    aoSalvar?.();
  });
  if (id) {
    $('#ev-excluir', el).onclick = tentar(async () => { if (!confirm('Excluir este item da agenda?')) return; await api('DELETE', `/api/eventos/${id}`); fechar(); aviso('Item excluído.'); aoSalvar?.(); });
    const mudarStatus = (status) => tentar(async () => { await api('PUT', `/api/eventos/${id}`, { status }); fechar(); aviso(status === 'concluido' ? 'Concluído!' : 'Reaberto.'); aoSalvar?.(); });
    if ($('#ev-concluir', el)) $('#ev-concluir', el).onclick = mudarStatus('concluido');
    if ($('#ev-reabrir', el)) $('#ev-reabrir', el).onclick = mudarStatus('pendente');
  }
}

// ---------------- Agenda ----------------
TELAS.agenda = async (tela, r) => {
  const hoje = hojeISO();
  const mes = r.q.get('mes') || hoje.slice(0, 7);
  const sel = r.q.get('dia') || (mes === hoje.slice(0, 7) ? hoje : `${mes}-01`);
  const resp = r.q.get('resp') ?? 'eu';
  const tipo = r.q.get('tipo') || '';
  const lista = r.q.get('lista') === '1';
  const conferir = r.q.get('conferir') === '1';
  const nav = (mudar) => {
    const q = new URLSearchParams({ mes, dia: sel, resp, tipo, lista: lista ? '1' : '', conferir: conferir ? '1' : '', ...mudar });
    for (const [k, v] of [...q]) if (v === '') q.delete(k);
    location.hash = `#/agenda?${q}`;
  };
  const [ano, m] = mes.split('-').map(Number);
  const primeiro = new Date(ano, m - 1, 1);
  const inicioGrade = new Date(ano, m - 1, 1 - primeiro.getDay());
  const dias = Array.from({ length: 42 }, (_, i) => { const d = new Date(inicioGrade); d.setDate(d.getDate() + i); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const params = new URLSearchParams();
  if (resp) params.set('responsavel', resp);
  if (tipo) params.set('tipo', tipo);
  if (conferir) params.set('conferir', '1');
  else if (lista) { params.set('status', 'pendente'); params.set('ate', `${hoje.slice(0, 4) * 1 + 1}${hoje.slice(4)}`); }
  else { params.set('de', dias[0]); params.set('ate', dias[41]); }
  const [eventos, fer] = await Promise.all([api('GET', `/api/eventos?${params}`), api('GET', `/api/feriados?ano=${ano}`)]);
  const feriados = new Map([...fer.nacionais, ...fer.cadastrados.map((f) => ({ ...f, data: f.recorrente ? `${ano}${f.data.slice(4)}` : f.data }))].map((f) => [f.data, f.descricao]));
  const porDia = new Map();
  for (const e of eventos) { if (!porDia.has(e.data)) porDia.set(e.data, []); porDia.get(e.data).push(e); }
  const mesAnt = new Date(ano, m - 2, 1), mesProx = new Date(ano, m, 1);
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const doDia = porDia.get(sel) || [];

  tela.innerHTML = `
    <div class="topo"><h1>Agenda e prazos</h1><button class="btn primario" id="novo">${ICONE.mais1} Novo</button></div>
    <div class="filtros">
      <div class="chips">
        <button class="chip${!lista && !conferir ? ' ativo' : ''}" data-modo="mes">Mês</button>
        <button class="chip${lista ? ' ativo' : ''}" data-modo="lista">Pendentes</button>
        <button class="chip${conferir ? ' ativo' : ''}" data-modo="conferir">Prazos a conferir</button>
      </div>
      <select id="resp" style="max-width:200px">${opcoes([['eu', 'Minha agenda'], ['', 'Toda a equipe'], ...estado.usuarios.map((u) => [u.id, u.nome])], resp)}</select>
      <select id="tipo" style="max-width:170px">${opcoes(Object.entries(TIPOS), tipo, 'Todos os tipos')}</select>
    </div>
    ${lista || conferir ? `<section class="cartao">${eventos.length ? `<ul class="lista">${eventos.map(itemEvento).join('')}</ul>` : `<div class="vazio">${conferir ? 'Nenhum prazo aguardando conferência.' : 'Nada pendente.'}</div>`}</section>` : `
    <div class="grade g2">
      <section class="cartao">
        <div class="acoes" style="margin-bottom:10px"><button class="btn pequeno" id="ant">‹</button>
          <h2 style="margin:0;flex:1;text-align:center;text-transform:capitalize">${MESES[m - 1]} ${ano}</h2>
          <button class="btn pequeno" id="prox">›</button></div>
        <div class="cal">${SEMANA.map((s) => `<div class="dsem">${s}</div>`).join('')}
          ${dias.map((d) => {
            const dow = new Date(`${d}T12:00:00`).getDay();
            const nu = dow === 0 || dow === 6 || feriados.has(d);
            const evs = porDia.get(d) || [];
            return `<button data-dia="${d}" class="${d.slice(0, 7) !== mes ? 'fora' : ''}${d === hoje ? ' hoje' : ''}${d === sel ? ' sel' : ''}${nu ? ' naoutil' : ''}" title="${esc(feriados.get(d) || '')}">
              <span class="n">${Number(d.slice(8))}</span><span class="pontos">${evs.slice(0, 4).map((e) => `<i class="${e.tipo}"></i>`).join('')}</span></button>`;
          }).join('')}</div>
        <p class="suave pequeno">Dias em cinza: fins de semana e feriados. <a href="#/feriados">Ver feriados</a></p>
      </section>
      <section class="cartao"><h2>${br(sel)} <span class="suave pequeno">${quando(sel)}</span></h2>
        ${feriados.has(sel) ? `<p>${etq('cancelado', feriados.get(sel))}</p>` : ''}
        ${doDia.length ? `<ul class="lista">${doDia.map(itemEvento).join('')}</ul>` : '<div class="vazio">Nada marcado neste dia.</div>'}
      </section>
    </div>`}`;
  $$('[data-modo]', tela).forEach((b) => { b.onclick = () => nav({ lista: b.dataset.modo === 'lista' ? '1' : '', conferir: b.dataset.modo === 'conferir' ? '1' : '' }); });
  $('#resp').onchange = (e) => nav({ resp: e.target.value });
  $('#tipo').onchange = (e) => nav({ tipo: e.target.value });
  $$('[data-dia]', tela).forEach((b) => { b.onclick = () => nav({ dia: b.dataset.dia, mes: b.dataset.dia.slice(0, 7) }); });
  if ($('#ant')) { $('#ant').onclick = () => nav({ mes: ymd(mesAnt), dia: `${ymd(mesAnt)}-01` }); $('#prox').onclick = () => nav({ mes: ymd(mesProx), dia: `${ymd(mesProx)}-01` }); }
  $('#novo').onclick = () => abrirEvento({ preset: { data: lista || conferir ? '' : sel }, aoSalvar: recarregar });
  ligarEventos(tela, recarregar);
};

// ---------------- Processos ----------------
async function abrirProcesso({ processo, preset = {}, aoSalvar }) {
  const p = processo || { situacao: 'ativo', responsavel_id: estado.usuario.id, ...preset };
  const contatos = await listaContatos();
  const { el, fechar } = folha({
    titulo: processo ? 'Editar processo' : 'Novo processo', larga: true,
    corpo: `<form id="f-proc">
      <label class="campo"><span>Título / ação</span><input type="text" name="titulo" required value="${esc(p.titulo || '')}" placeholder="Ex.: Ação de cobrança — Maria x Banco"></label>
      <div class="grade g2">
        <label class="campo"><span>Número (CNJ)</span><input type="text" name="numero" value="${esc(p.numero || '')}" placeholder="0000000-00.0000.0.00.0000" inputmode="numeric"></label>
        <label class="campo"><span>Cliente</span><select name="cliente_id">${opcoes(contatos.map((c) => [c.id, c.nome]), p.cliente_id, 'Selecione')}</select>
          <div class="ajuda"><a href="#" id="novo-contato">+ Cadastrar novo contato</a></div></label>
        <label class="campo"><span>Parte contrária</span><input type="text" name="parte_contraria" value="${esc(p.parte_contraria || '')}"></label>
        <label class="campo"><span>Área</span><input type="text" name="area" value="${esc(p.area || '')}" placeholder="Cível, Trabalhista, Família…" list="areas"></label>
        <label class="campo"><span>Tribunal</span><input type="text" name="tribunal" value="${esc(p.tribunal || '')}"></label>
        <label class="campo"><span>Vara / órgão</span><input type="text" name="orgao" value="${esc(p.orgao || '')}"></label>
        <label class="campo"><span>Classe</span><input type="text" name="classe" value="${esc(p.classe || '')}"></label>
        <label class="campo"><span>Assunto</span><input type="text" name="assunto" value="${esc(p.assunto || '')}"></label>
        <label class="campo"><span>UF (para feriados locais)</span><select name="uf">${opcoesUF(p.uf)}</select></label>
        <label class="campo"><span>Valor da causa (R$)</span><input type="text" name="valor_causa" inputmode="decimal" value="${p.valor_causa != null ? esc(String(p.valor_causa).replace('.', ',')) : ''}"></label>
        <label class="campo"><span>Responsável</span><select name="responsavel_id">${opcoesUsuarios(p.responsavel_id)}</select></label>
        <label class="campo"><span>Situação</span><select name="situacao">${opcoes(Object.entries(SIT_PROC), p.situacao)}</select></label>
      </div>
      <datalist id="areas">${['Cível', 'Trabalhista', 'Família', 'Previdenciário', 'Tributário', 'Criminal', 'Consumidor', 'Empresarial', 'Administrativo'].map((a) => `<option value="${a}">`).join('')}</datalist>
      <label class="check"><input type="checkbox" name="confidencial" ${p.confidencial ? 'checked' : ''}> Confidencial — só o chefe, o responsável e quem for autorizado podem ver</label>
      <label class="campo"><span>Observações</span><textarea name="observacoes">${esc(p.observacoes || '')}</textarea></label>
    </form>`,
    rodape: '<button class="btn" id="p-cancelar">Cancelar</button><button class="btn primario" id="p-salvar">Salvar</button>',
  });
  const f = $('#f-proc', el);
  $('#novo-contato', el).onclick = (e) => { e.preventDefault(); abrirContato({ aoSalvar: async (novoId) => { cacheContatos = null; const cs = await listaContatos(); f.cliente_id.innerHTML = opcoes(cs.map((c) => [c.id, c.nome]), novoId, 'Selecione'); } }); };
  $('#p-cancelar', el).onclick = fechar;
  $('#p-salvar', el).onclick = tentar(async () => {
    if (!f.reportValidity()) return;
    const d = dadosForm(f);
    let novoId = processo?.id;
    if (processo) await api('PUT', `/api/processos/${processo.id}`, d);
    else novoId = (await api('POST', '/api/processos', d)).id;
    cacheProcessos = null;
    fechar();
    aviso('Processo salvo.');
    if (aoSalvar) aoSalvar(novoId); else location.hash = `#/processos/${novoId}`;
  });
}

TELAS.processos = async (tela, r) => {
  if (r.id) return telaProcesso(tela, Number(r.id), r.q.get('aba') || 'resumo');
  const q = r.q.get('q') || '';
  const resp = r.q.get('resp') || '';
  const sit = r.q.get('sit') ?? 'ativo';
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (resp) params.set('responsavel', resp);
  if (sit) params.set('situacao', sit);
  const lista = await api('GET', `/api/processos?${params}`);
  const nav = (mudar) => { location.hash = `#/processos?${new URLSearchParams({ q, resp, sit, ...mudar })}`; };
  tela.innerHTML = `
    <div class="topo"><h1>Processos</h1><button class="btn" id="dj">Consultar no DataJud</button><button class="btn primario" id="novo">${ICONE.mais1} Novo processo</button></div>
    <div class="filtros">
      <div class="chips">${[['ativo', 'Ativos'], ['suspenso', 'Suspensos'], ['encerrado', 'Encerrados'], ['arquivado', 'Arquivados'], ['', 'Todos']].map(([v, t]) => `<button class="chip${v === sit ? ' ativo' : ''}" data-sit="${v}">${t}</button>`).join('')}</div>
      <select id="resp" style="max-width:200px">${opcoes([['', 'Toda a equipe'], ['eu', 'Meus processos'], ...estado.usuarios.map((u) => [u.id, u.nome])], resp)}</select>
      <input type="search" class="busca" id="q" placeholder="Buscar por título, número, cliente…" value="${esc(q)}">
    </div>
    <section class="cartao">${lista.length ? `<ul class="lista">${lista.map((p) => `<li><a class="item" href="#/processos/${p.id}">
      <div class="corpo"><span class="titulo">${esc(p.titulo)}</span>
      <span class="sub">${esc([p.numero, p.cliente_nome, p.orgao || p.tribunal].filter(Boolean).join(' · '))}</span>
      <div class="acoes" style="margin-top:4px">${p.confidencial ? etq('confidencial', 'Confidencial') : ''}${p.area ? etq('', p.area) : ''}${p.situacao !== 'ativo' ? etq('arquivada', SIT_PROC[p.situacao] || p.situacao) : ''}</div></div>
      <div class="lado"><span class="suave pequeno">${esc(p.responsavel_nome || 'Sem responsável')}</span>${p.proximo_prazo ? etq(p.proximo_prazo < hojeISO() ? 'atrasado' : 'prazo', `Prazo ${br(p.proximo_prazo)}`) : ''}</div></a></li>`).join('')}</ul>` : '<div class="vazio">Nenhum processo encontrado.</div>'}</section>`;
  $$('[data-sit]', tela).forEach((b) => { b.onclick = () => nav({ sit: b.dataset.sit }); });
  $('#resp').onchange = (e) => nav({ resp: e.target.value });
  $('#q').onkeydown = (e) => { if (e.key === 'Enter') nav({ q: e.target.value }); };
  $('#novo').onclick = () => abrirProcesso({});
  $('#dj').onclick = () => consultaDataJudAvulsa();
};

function htmlDataJud(dj) {
  if (!dj) return '<div class="vazio">Ainda não consultado.</div>';
  if (!dj.encontrado) return `<div class="vazio">Processo não encontrado no DataJud (índice ${esc(dj.indice)}). Processos sigilosos ou muito recentes podem não aparecer.</div>`;
  return `<dl class="dados">
      <dt>Tribunal</dt><dd>${esc(dj.tribunal || '')} ${dj.grau ? `(${esc(dj.grau)})` : ''}</dd>
      <dt>Classe</dt><dd>${esc(dj.classe || '—')}</dd>
      <dt>Assuntos</dt><dd>${esc((dj.assuntos || []).join('; ') || '—')}</dd>
      <dt>Órgão julgador</dt><dd>${esc(dj.orgao || '—')}</dd>
      <dt>Ajuizamento</dt><dd>${dj.dataAjuizamento ? brHora(dj.dataAjuizamento).slice(0, 10) : '—'}</dd>
      <dt>Sistema</dt><dd>${esc(dj.sistema || '—')}</dd>
      <dt>Atualizado no CNJ</dt><dd>${dj.ultimaAtualizacao ? brHora(dj.ultimaAtualizacao) : '—'}</dd></dl>
    <h3 class="mt">Movimentações</h3>
    <ul class="lista">${(dj.movimentos || []).map((m) => `<li class="item" style="cursor:default"><div class="corpo"><span class="titulo">${esc(m.nome)}</span><span class="sub">${m.data ? brHora(m.data) : ''}${m.grau ? ` · ${esc(m.grau)}` : ''}${m.complemento ? ` · ${esc(m.complemento)}` : ''}</span></div></li>`).join('') || '<li class="vazio">Sem movimentações.</li>'}</ul>`;
}

function consultaDataJudAvulsa() {
  const { el } = folha({
    titulo: 'Consulta pública no DataJud (CNJ)', larga: true,
    corpo: `<form id="f-dj" class="acoes"><input type="text" name="numero" class="busca" placeholder="Número CNJ (20 dígitos)" required inputmode="numeric"><button class="btn primario">${ICONE.busca} Consultar</button></form><div id="dj-res" class="mt"></div>`,
  });
  $('#f-dj', el).onsubmit = tentar(async (e) => {
    e.preventDefault();
    $('#dj-res', el).innerHTML = '<div class="carregando" style="min-height:80px"><span class="giro"></span></div>';
    try { $('#dj-res', el).innerHTML = htmlDataJud(await api('GET', `/api/datajud?numero=${encodeURIComponent(e.target.numero.value)}`)); } catch (err) { $('#dj-res', el).innerHTML = `<div class="vazio">${esc(err.message)}</div>`; }
  });
}

async function telaProcesso(tela, id, aba) {
  const p = await api('GET', `/api/processos/${id}`);
  const podeAcesso = ehChefe() || p.responsavel_id === estado.usuario.id;
  const abas = [['resumo', 'Resumo'], ['agenda', `Agenda (${p.eventos.filter((e) => e.status === 'pendente').length})`], ['publicacoes', `Publicações (${p.publicacoes.length})`], ['documentos', `Documentos (${p.documentos.length})`], ['partes', 'Partes'], ['datajud', 'DataJud'], ...(p.confidencial && podeAcesso ? [['acesso', 'Acesso']] : [])];
  const irAba = (a) => { location.hash = `#/processos/${id}?aba=${a}`; };
  let corpo = '';
  if (aba === 'resumo') {
    corpo = `<div class="grade g2"><section class="cartao"><dl class="dados">
      <dt>Número</dt><dd>${esc(p.numero || '—')}</dd>
      <dt>Cliente</dt><dd>${p.cliente_id ? `<a href="#/contatos/${p.cliente_id}">${esc(p.cliente_nome)}</a>` : '—'}</dd>
      <dt>Parte contrária</dt><dd>${esc(p.parte_contraria || '—')}</dd>
      <dt>Tribunal</dt><dd>${esc(p.tribunal || '—')}</dd>
      <dt>Vara / órgão</dt><dd>${esc(p.orgao || '—')}</dd>
      <dt>Classe</dt><dd>${esc(p.classe || '—')}</dd>
      <dt>Assunto</dt><dd>${esc(p.assunto || '—')}</dd>
      <dt>Área</dt><dd>${esc(p.area || '—')}</dd>
      <dt>Valor da causa</dt><dd>${p.valor_causa ? moeda(p.valor_causa) : '—'}</dd>
      <dt>Responsável</dt><dd>${esc(p.responsavel_nome || '—')}</dd>
      <dt>Situação</dt><dd>${esc(SIT_PROC[p.situacao] || p.situacao)}</dd></dl>
      ${p.observacoes ? `<p style="white-space:pre-wrap">${esc(p.observacoes)}</p>` : ''}</section>
      <section class="cartao"><h2>Próximos itens</h2>${p.eventos.filter((e) => e.status === 'pendente').length ? `<ul class="lista">${p.eventos.filter((e) => e.status === 'pendente').sort((a, b) => a.data.localeCompare(b.data)).slice(0, 6).map(itemEvento).join('')}</ul>` : '<div class="vazio">Nada pendente.</div>'}</section></div>`;
  } else if (aba === 'agenda') {
    corpo = `<section class="cartao"><div class="acoes" style="margin-bottom:8px"><button class="btn primario" id="novo-ev">${ICONE.mais1} Novo prazo ou compromisso</button></div>
      ${p.eventos.length ? `<ul class="lista">${p.eventos.map(itemEvento).join('')}</ul>` : '<div class="vazio">Nenhum item.</div>'}</section>`;
  } else if (aba === 'publicacoes') {
    corpo = `<section class="cartao">${p.publicacoes.length ? `<ul class="lista">${p.publicacoes.map((x) => itemPublicacao({ ...x, numero_processo: br(x.data_disponibilizacao), data_disponibilizacao: null, responsavel_nome: ' ' })).join('')}</ul>` : '<div class="vazio">Nenhuma publicação vinculada. As publicações do DJEN com este número são vinculadas automaticamente.</div>'}</section>`;
  } else if (aba === 'documentos') {
    corpo = `<section class="cartao"><div class="acoes" style="margin-bottom:8px">
      <label class="btn primario">${ICONE.mais1} Anexar arquivo<input type="file" id="arq" multiple hidden></label>
      <button class="btn" id="gerar">${ICONE.modelos} Gerar de modelo do Word</button></div>
      ${p.documentos.length ? `<ul class="lista">${p.documentos.map((d) => `<li class="item" style="cursor:default"><div class="corpo"><span class="titulo">${esc(d.nome)}</span><span class="sub">${tamanho(d.tamanho)} · ${brHora(d.criado_em)}${d.enviado_por_nome ? ` · ${esc(d.enviado_por_nome)}` : ''}</span></div>
        <div class="acoes"><button class="btn pequeno" data-baixar="${d.id}">${ICONE.baixar}</button><button class="btn pequeno perigo" data-excluir="${d.id}">Excluir</button></div></li>`).join('')}</ul>` : '<div class="vazio">Nenhum documento anexado.</div>'}</section>`;
  } else if (aba === 'partes') {
    const contatos = await listaContatos();
    corpo = `<section class="cartao"><ul class="lista">${p.partes.map((x) => `<li class="item" style="cursor:default"><div class="corpo"><a class="titulo" href="#/contatos/${x.contato_id}">${esc(x.nome)}</a><span class="sub">${esc(x.polo)}${x.cpf_cnpj ? ` · ${esc(x.cpf_cnpj)}` : ''}</span></div><button class="btn pequeno perigo" data-parte="${x.id}">Remover</button></li>`).join('') || '<li class="vazio">Nenhuma parte cadastrada.</li>'}</ul>
      <form id="f-parte" class="acoes mt"><select name="contato_id" style="max-width:280px" required>${opcoes(contatos.map((c) => [c.id, c.nome]), '', 'Contato…')}</select>
      <select name="polo" style="max-width:200px">${opcoes([['cliente', 'Cliente'], ['autor', 'Autor'], ['réu', 'Réu'], ['terceiro', 'Terceiro interessado'], ['testemunha', 'Testemunha'], ['perito', 'Perito']], 'cliente')}</select>
      <button class="btn">Adicionar</button></form></section>`;
  } else if (aba === 'datajud') {
    corpo = `<section class="cartao"><div class="acoes" style="margin-bottom:10px"><button class="btn primario" id="consultar">${ICONE.atualizar} Consultar agora</button>
      ${p.datajud_em ? `<span class="suave pequeno">Última consulta: ${brHora(p.datajud_em)}</span>` : ''}</div>${htmlDataJud(p.datajud)}</section>`;
  } else if (aba === 'acesso') {
    corpo = `<section class="cartao"><p class="suave">Processo confidencial. Além do chefe e do responsável, só as pessoas marcadas abaixo podem ver o processo, suas publicações, prazos e documentos.</p>
      <form id="f-acesso">${estado.usuarios.filter((u) => u.ativo && u.papel !== 'chefe' && u.id !== p.responsavel_id).map((u) => `<label class="check"><input type="checkbox" value="${u.id}" ${p.acesso.includes(u.id) ? 'checked' : ''}> ${esc(u.nome)} <span class="suave pequeno">${PAPEIS[u.papel]}</span></label>`).join('') || '<p class="vazio">Não há outras pessoas na equipe.</p>'}
      <button class="btn primario mt">Salvar acesso</button></form></section>`;
  }
  tela.innerHTML = `
    <button class="voltar" onclick="location.hash='#/processos'">${ICONE.voltar} Processos</button>
    <div class="topo"><h1>${esc(p.titulo)}</h1>${p.confidencial ? etq('confidencial', 'Confidencial') : ''}
      <button class="btn" id="editar">Editar</button>${ehChefe() ? '<button class="btn perigo" id="excluir">Excluir</button>' : ''}</div>
    <div class="abas">${abas.map(([a, t]) => `<button data-aba="${a}" class="${a === aba ? 'ativo' : ''}">${t}</button>`).join('')}</div>
    ${corpo}`;
  $$('[data-aba]', tela).forEach((b) => { b.onclick = () => irAba(b.dataset.aba); });
  $('#editar').onclick = () => abrirProcesso({ processo: p, aoSalvar: recarregar });
  if ($('#excluir')) $('#excluir').onclick = tentar(async () => { if (!confirm('Excluir o processo com sua agenda e documentos? Esta ação não pode ser desfeita.')) return; await api('DELETE', `/api/processos/${id}`); cacheProcessos = null; location.hash = '#/processos'; });
  ligarEventos(tela, recarregar);
  if ($('#novo-ev')) $('#novo-ev').onclick = () => abrirEvento({ preset: { processo_id: id, responsavel_id: p.responsavel_id, uf: p.uf }, aoSalvar: recarregar });
  if ($('#arq')) $('#arq').onchange = tentar(async (e) => {
    for (const a of e.target.files) await api('POST', '/api/documentos', { processo_id: id, contato_id: p.cliente_id, nome: a.name, mime: a.type, base64: await arquivoBase64(a) });
    aviso('Arquivo(s) anexado(s).'); recarregar();
  });
  $$('[data-baixar]', tela).forEach((b) => { b.onclick = tentar(() => baixar('GET', `/api/documentos/${b.dataset.baixar}`)); });
  $$('[data-excluir]', tela).forEach((b) => { b.onclick = tentar(async () => { if (!confirm('Excluir este documento?')) return; await api('DELETE', `/api/documentos/${b.dataset.excluir}`); recarregar(); }); });
  if ($('#gerar')) $('#gerar').onclick = () => abrirGerarDocumento({ processo_id: id, cliente_id: p.cliente_id, aoGerar: recarregar });
  if ($('#f-parte')) $('#f-parte').onsubmit = tentar(async (e) => { e.preventDefault(); await api('POST', `/api/processos/${id}/partes`, dadosForm(e.target)); recarregar(); });
  $$('[data-parte]', tela).forEach((b) => { b.onclick = tentar(async () => { await api('DELETE', `/api/processos/${id}/partes/${b.dataset.parte}`); recarregar(); }); });
  if ($('#consultar')) $('#consultar').onclick = tentar(async (e) => { e.currentTarget.disabled = true; e.currentTarget.innerHTML = '<span class="giro" style="width:16px;height:16px"></span> Consultando…'; try { await api('POST', `/api/processos/${id}/datajud`); aviso('DataJud consultado.'); } finally { recarregar(); } });
  if ($('#f-acesso')) $('#f-acesso').onsubmit = tentar(async (e) => { e.preventDefault(); await api('PUT', `/api/processos/${id}/acesso`, { usuarios: $$('input:checked', e.target).map((i) => Number(i.value)) }); aviso('Acesso atualizado.'); });
}

// ---------------- Contatos ----------------
async function abrirContato({ contato, aoSalvar }) {
  const c = contato || { tipo: 'PF' };
  const { el, fechar } = folha({
    titulo: contato ? 'Editar contato' : 'Novo contato', larga: true,
    corpo: `<form id="f-ct"><div class="grade g2">
      <label class="campo"><span>Tipo</span><select name="tipo">${opcoes([['PF', 'Pessoa física'], ['PJ', 'Pessoa jurídica']], c.tipo)}</select></label>
      <label class="campo"><span>Nome / razão social</span><input type="text" name="nome" required value="${esc(c.nome || '')}"></label>
      <label class="campo"><span>CPF / CNPJ</span><input type="text" name="cpf_cnpj" value="${esc(c.cpf_cnpj || '')}" inputmode="numeric"></label>
      <label class="campo pf"><span>RG</span><input type="text" name="rg" value="${esc(c.rg || '')}"></label>
      <label class="campo pf"><span>Nacionalidade</span><input type="text" name="nacionalidade" value="${esc(c.nacionalidade || 'brasileira')}"></label>
      <label class="campo pf"><span>Estado civil</span><input type="text" name="estado_civil" value="${esc(c.estado_civil || '')}" list="ec"></label>
      <label class="campo pf"><span>Profissão</span><input type="text" name="profissao" value="${esc(c.profissao || '')}"></label>
      <label class="campo"><span>E-mail</span><input type="email" name="email" value="${esc(c.email || '')}"></label>
      <label class="campo"><span>Telefone</span><input type="text" name="telefone" value="${esc(c.telefone || '')}" inputmode="tel"></label>
      <label class="campo"><span>Endereço</span><input type="text" name="endereco" value="${esc(c.endereco || '')}" placeholder="Rua, número, complemento, bairro"></label>
      <label class="campo"><span>Cidade</span><input type="text" name="cidade" value="${esc(c.cidade || '')}"></label>
      <div class="grade g2"><label class="campo"><span>UF</span><select name="uf">${opcoesUF(c.uf)}</select></label>
      <label class="campo"><span>CEP</span><input type="text" name="cep" value="${esc(c.cep || '')}" inputmode="numeric"></label></div>
      </div><datalist id="ec">${['solteiro(a)', 'casado(a)', 'divorciado(a)', 'viúvo(a)', 'em união estável'].map((x) => `<option value="${x}">`).join('')}</datalist>
      <label class="campo"><span>Observações</span><textarea name="observacoes">${esc(c.observacoes || '')}</textarea></label></form>`,
    rodape: '<button class="btn" id="c-cancelar">Cancelar</button><button class="btn primario" id="c-salvar">Salvar</button>',
  });
  const f = $('#f-ct', el);
  const ajustar = () => $$('.pf', el).forEach((x) => x.classList.toggle('oculto', f.tipo.value === 'PJ'));
  f.tipo.onchange = ajustar; ajustar();
  $('#c-cancelar', el).onclick = fechar;
  $('#c-salvar', el).onclick = tentar(async () => {
    if (!f.reportValidity()) return;
    const d = dadosForm(f);
    let novoId = contato?.id;
    if (contato) await api('PUT', `/api/contatos/${contato.id}`, d); else novoId = (await api('POST', '/api/contatos', d)).id;
    cacheContatos = null;
    fechar(); aviso('Contato salvo.');
    aoSalvar ? aoSalvar(novoId) : (location.hash = `#/contatos/${novoId}`);
  });
}

TELAS.contatos = async (tela, r) => {
  if (r.id) {
    const c = await api('GET', `/api/contatos/${r.id}`);
    tela.innerHTML = `<button class="voltar" onclick="location.hash='#/contatos'">${ICONE.voltar} Contatos</button>
      <div class="topo"><h1>${esc(c.nome)}</h1><button class="btn" id="editar">Editar</button><button class="btn" id="gerar">${ICONE.modelos} Gerar documento</button>${ehChefe() ? '<button class="btn perigo" id="excluir">Excluir</button>' : ''}</div>
      <div class="grade g2"><section class="cartao"><dl class="dados">
        <dt>Tipo</dt><dd>${c.tipo === 'PJ' ? 'Pessoa jurídica' : 'Pessoa física'}</dd>
        <dt>${c.tipo === 'PJ' ? 'CNPJ' : 'CPF'}</dt><dd>${esc(c.cpf_cnpj || '—')}</dd>
        ${c.tipo === 'PF' ? `<dt>RG</dt><dd>${esc(c.rg || '—')}</dd><dt>Qualificação</dt><dd>${esc([c.nacionalidade, c.estado_civil, c.profissao].filter(Boolean).join(', ') || '—')}</dd>` : ''}
        <dt>E-mail</dt><dd>${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : '—'}</dd>
        <dt>Telefone</dt><dd>${c.telefone ? `<a href="tel:${esc(c.telefone)}">${esc(c.telefone)}</a>` : '—'}</dd>
        <dt>Endereço</dt><dd>${esc([c.endereco, c.cidade && `${c.cidade}/${c.uf || ''}`, c.cep].filter(Boolean).join(', ') || '—')}</dd></dl>
        ${c.observacoes ? `<p style="white-space:pre-wrap">${esc(c.observacoes)}</p>` : ''}</section>
      <section class="cartao"><h2>Processos</h2>${c.processos.length ? `<ul class="lista">${c.processos.map((p) => `<li><a class="item" href="#/processos/${p.id}"><div class="corpo"><span class="titulo">${esc(p.titulo)}</span><span class="sub">${esc(p.numero || '')}</span></div></a></li>`).join('')}</ul>` : '<div class="vazio">Nenhum processo.</div>'}
        <h2 class="mt">Contratos de honorários</h2>${c.contratos.length ? `<ul class="lista">${c.contratos.map((k) => `<li class="item" style="cursor:default"><div class="corpo"><span class="titulo">${k.modalidade === 'exito' ? `Êxito ${k.percentual_exito}%` : moeda(k.valor)}${k.modalidade === 'misto' ? ` + ${k.percentual_exito}% êxito` : ''}</span><span class="sub">${brHora(k.criado_em)}</span></div></li>`).join('')}</ul>` : '<div class="vazio">Nenhum contrato.</div>'}
      </section></div>`;
    $('#editar').onclick = () => abrirContato({ contato: c, aoSalvar: recarregar });
    $('#gerar').onclick = () => abrirGerarDocumento({ cliente_id: c.id });
    if ($('#excluir')) $('#excluir').onclick = tentar(async () => { if (!confirm('Excluir este contato?')) return; await api('DELETE', `/api/contatos/${c.id}`); cacheContatos = null; location.hash = '#/contatos'; });
    return;
  }
  const q = r.q.get('q') || '';
  const lista = await api('GET', `/api/contatos?q=${encodeURIComponent(q)}`);
  tela.innerHTML = `<div class="topo"><h1>Contatos</h1><button class="btn primario" id="novo">${ICONE.mais1} Novo contato</button></div>
    <div class="filtros"><input type="search" class="busca" id="q" placeholder="Buscar por nome, CPF/CNPJ, e-mail…" value="${esc(q)}"></div>
    <section class="cartao">${lista.length ? `<ul class="lista">${lista.map((c) => `<li><a class="item" href="#/contatos/${c.id}"><div class="corpo"><span class="titulo">${esc(c.nome)}</span><span class="sub">${esc([c.cpf_cnpj, c.telefone, c.email, c.cidade && `${c.cidade}/${c.uf || ''}`].filter(Boolean).join(' · '))}</span></div><div class="lado">${etq('', c.tipo)}</div></a></li>`).join('')}</ul>` : '<div class="vazio">Nenhum contato.</div>'}</section>`;
  $('#novo').onclick = () => abrirContato({});
  $('#q').onkeydown = (e) => { if (e.key === 'Enter') location.hash = `#/contatos?q=${encodeURIComponent(e.target.value)}`; };
};

// ---------------- Modelos e contratos ----------------
async function abrirGerarDocumento({ processo_id, cliente_id, contrato_id, modelo_id, aoGerar }) {
  const [{ modelos }, contatos, processos] = await Promise.all([api('GET', '/api/modelos'), listaContatos(), listaProcessos()]);
  const { el, fechar } = folha({
    titulo: 'Gerar documento do modelo',
    corpo: `<form id="f-gerar">
      <label class="campo"><span>Modelo</span><select name="modelo">${opcoes(modelos.map((m) => [m.id, m.nome]), modelo_id || modelos[0]?.id)}</select></label>
      <label class="campo"><span>Cliente</span><select name="cliente_id" required>${opcoes(contatos.map((c) => [c.id, c.nome]), cliente_id, 'Selecione')}</select></label>
      <label class="campo"><span>Processo (opcional)</span><select name="processo_id">${opcoes(processos.map((p) => [p.id, `${p.titulo}${p.numero ? ` — ${p.numero}` : ''}`]), processo_id, 'Sem processo')}</select></label>
      <label class="check"><input type="checkbox" name="salvar" checked> Guardar uma cópia nos documentos</label>
      <p class="ajuda">O documento sai preenchido com os dados do cliente, do processo e do escritório, com valores por extenso.</p></form>`,
    rodape: `<button class="btn" id="g-cancelar">Cancelar</button><button class="btn primario" id="g-ok">${ICONE.baixar} Gerar .docx</button>`,
  });
  const f = $('#f-gerar', el);
  $('#g-cancelar', el).onclick = fechar;
  $('#g-ok', el).onclick = tentar(async () => {
    if (!f.reportValidity()) return;
    const d = dadosForm(f);
    await baixar('POST', `/api/modelos/${d.modelo}/gerar`, { cliente_id: d.cliente_id, processo_id: d.processo_id, contrato_id, salvar: d.salvar });
    fechar(); aviso('Documento gerado.'); aoGerar?.();
  });
}

function abrirContrato({ aoSalvar }) {
  Promise.all([listaContatos(), listaProcessos()]).then(([contatos, processos]) => {
    const { el, fechar } = folha({
      titulo: 'Novo contrato de honorários', larga: true,
      corpo: `<form id="f-k"><div class="grade g2">
        <label class="campo"><span>Cliente</span><select name="cliente_id" required>${opcoes(contatos.map((c) => [c.id, c.nome]), '', 'Selecione')}</select></label>
        <label class="campo"><span>Processo (opcional)</span><select name="processo_id">${opcoes(processos.map((p) => [p.id, p.titulo]), '', 'Sem processo')}</select></label></div>
        <label class="campo"><span>Objeto (serviços contratados)</span><textarea name="objeto" required placeholder="Ex.: propositura e acompanhamento de ação de cobrança até o trânsito em julgado"></textarea></label>
        <div class="grade g3">
          <label class="campo"><span>Modalidade</span><select name="modalidade">${opcoes([['fixo', 'Valor fixo'], ['exito', 'Somente êxito'], ['misto', 'Fixo + êxito']], 'fixo')}</select></label>
          <label class="campo fixo"><span>Valor total (R$)</span><input type="text" name="valor" inputmode="decimal" placeholder="0,00"></label>
          <label class="campo fixo"><span>Parcelas</span><input type="number" name="parcelas" min="1" max="120" value="1"></label>
          <label class="campo exito"><span>Êxito (%)</span><input type="text" name="percentual_exito" inputmode="decimal" placeholder="30"></label>
          <label class="campo fixo"><span>1º vencimento</span><input type="date" name="primeiro_vencimento"></label>
          <label class="campo fixo"><span>Forma de pagamento</span><input type="text" name="forma_pagamento" placeholder="PIX, boleto, transferência…"></label>
        </div>
        <p class="memoria fixo" id="extenso">Valor por extenso aparecerá aqui.</p>
        <label class="campo"><span>Disposições adicionais (opcional)</span><textarea name="observacoes"></textarea></label></form>`,
      rodape: `<button class="btn" id="k-cancelar">Cancelar</button><button class="btn primario" id="k-ok">${ICONE.baixar} Salvar e gerar contrato</button>`,
    });
    const f = $('#f-k', el);
    const ajustar = () => {
      $$('.fixo', el).forEach((x) => x.classList.toggle('oculto', f.modalidade.value === 'exito'));
      $$('.exito', el).forEach((x) => x.classList.toggle('oculto', f.modalidade.value === 'fixo'));
    };
    f.modalidade.onchange = ajustar; ajustar();
    let t;
    const valorNum = () => Number(String(f.valor.value).replace(/\./g, '').replace(',', '.')) || 0;
    const atualizarExtenso = () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        const v = valorNum();
        const p = Math.max(1, Number(f.parcelas.value) || 1);
        const { extenso } = await api('GET', `/api/extenso?valor=${v}`);
        const parcela = Math.round((v / p) * 100) / 100;
        const ext2 = p > 1 ? (await api('GET', `/api/extenso?valor=${parcela}`)).extenso : '';
        $('#extenso', el).innerHTML = v ? `<b>${moeda(v)}</b> (${esc(extenso)})${p > 1 ? `<br>${p} parcelas de <b>${moeda(parcela)}</b> (${esc(ext2)})` : ''}` : 'Valor por extenso aparecerá aqui.';
      }, 300);
    };
    f.valor.oninput = atualizarExtenso; f.parcelas.oninput = atualizarExtenso;
    $('#k-cancelar', el).onclick = fechar;
    $('#k-ok', el).onclick = tentar(async () => {
      if (!f.reportValidity()) return;
      const d = dadosForm(f);
      const { id } = await api('POST', '/api/contratos', d);
      const { modelos } = await api('GET', '/api/modelos');
      const modelo = modelos.find((m) => m.categoria === 'contrato');
      if (modelo) await baixar('POST', `/api/modelos/${modelo.id}/gerar`, { contrato_id: id, salvar: true });
      fechar(); aviso('Contrato salvo e gerado.'); aoSalvar?.();
    });
  }).catch((e) => aviso(e.message, true));
}

TELAS.modelos = async (tela) => {
  const [{ modelos, marcadores }, contratos] = await Promise.all([api('GET', '/api/modelos'), api('GET', '/api/contratos')]);
  const CAT = { procuracao: 'Procuração', contrato: 'Contrato', outro: 'Outro' };
  const MOD = { fixo: 'Valor fixo', exito: 'Êxito', misto: 'Fixo + êxito' };
  tela.innerHTML = `<div class="topo"><h1>Modelos e contratos</h1><button class="btn" id="gerar">${ICONE.modelos} Gerar documento</button><button class="btn primario" id="novo-k">${ICONE.mais1} Contrato de honorários</button></div>
    <section class="cartao"><h2>Contratos de honorários</h2>
      ${contratos.length ? `<div class="rolar"><table class="tabela"><thead><tr><th>Cliente</th><th>Modalidade</th><th class="num">Valor</th><th>Processo</th><th>Data</th><th></th></tr></thead><tbody>
      ${contratos.map((k) => `<tr><td>${esc(k.cliente_nome)}</td><td>${MOD[k.modalidade]}${k.percentual_exito ? ` · ${String(k.percentual_exito).replace('.', ',')}%` : ''}</td><td class="num">${k.valor ? moeda(k.valor) : '—'}</td><td>${esc(k.processo_titulo || '—')}</td><td>${brHora(k.criado_em).slice(0, 10)}</td>
        <td class="acoes"><button class="btn pequeno" data-k="${k.id}">${ICONE.baixar} .docx</button><button class="btn pequeno perigo" data-kx="${k.id}">Excluir</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="vazio">Nenhum contrato ainda.</div>'}</section>
    <section class="cartao"><h2>Modelos do Word</h2>
      <ul class="lista">${modelos.map((m) => `<li class="item" style="cursor:default"><div class="corpo"><span class="titulo">${esc(m.nome)}</span><span class="sub">${CAT[m.categoria] || m.categoria}</span></div>
        <div class="acoes"><button class="btn pequeno" data-usar="${m.id}">Usar</button><button class="btn pequeno" data-arq="${m.id}">${ICONE.baixar}</button>${ehChefe() ? `<button class="btn pequeno perigo" data-mx="${m.id}">Excluir</button>` : ''}</div></li>`).join('')}</ul>
      <form id="f-modelo" class="mt"><h3>Enviar modelo próprio (.docx)</h3>
        <div class="grade g3"><label class="campo"><span>Nome</span><input type="text" name="nome" required></label>
        <label class="campo"><span>Categoria</span><select name="categoria">${opcoes(Object.entries(CAT), 'outro')}</select></label>
        <label class="campo"><span>Arquivo</span><input type="file" name="arquivo" accept=".docx" required></label></div>
        <button class="btn">Enviar modelo</button></form>
      <details class="mt"><summary><b>Marcadores disponíveis</b> — escreva-os no Word entre chaves, ex.: {cliente_nome}</summary>
        <div class="rolar mt"><table class="tabela"><tbody>${marcadores.map(([k, d]) => `<tr><td><code>{${esc(k)}}</code></td><td>${esc(d)}</td></tr>`).join('')}</tbody></table></div>
        <p class="ajuda">Trechos condicionais: {#tem_processo}…{/tem_processo}, {#tem_exito}…{/tem_exito}, {#tem_fixo}…{/tem_fixo}.</p></details>
    </section>`;
  $('#gerar').onclick = () => abrirGerarDocumento({});
  $('#novo-k').onclick = () => abrirContrato({ aoSalvar: recarregar });
  const modeloContrato = modelos.find((m) => m.categoria === 'contrato');
  $$('[data-k]', tela).forEach((b) => { b.onclick = tentar(async () => { if (!modeloContrato) throw new Error('Nenhum modelo de contrato cadastrado.'); await baixar('POST', `/api/modelos/${modeloContrato.id}/gerar`, { contrato_id: Number(b.dataset.k) }); }); });
  $$('[data-kx]', tela).forEach((b) => { b.onclick = tentar(async () => { if (!confirm('Excluir este contrato?')) return; await api('DELETE', `/api/contratos/${b.dataset.kx}`); recarregar(); }); });
  $$('[data-usar]', tela).forEach((b) => { b.onclick = () => abrirGerarDocumento({ modelo_id: Number(b.dataset.usar) }); });
  $$('[data-arq]', tela).forEach((b) => { b.onclick = tentar(() => baixar('GET', `/api/modelos/${b.dataset.arq}/arquivo`)); });
  $$('[data-mx]', tela).forEach((b) => { b.onclick = tentar(async () => { if (!confirm('Excluir este modelo?')) return; await api('DELETE', `/api/modelos/${b.dataset.mx}`); recarregar(); }); });
  $('#f-modelo').onsubmit = tentar(async (e) => {
    e.preventDefault();
    const f = e.target;
    await api('POST', '/api/modelos', { nome: f.nome.value, categoria: f.categoria.value, base64: await arquivoBase64(f.arquivo.files[0]) });
    aviso('Modelo enviado.'); recarregar();
  });
};

// ---------------- Equipe ----------------
function abrirUsuario(u, aoSalvar) {
  const novo = !u;
  u ||= { papel: 'advogado', ativo: 1 };
  const { el, fechar } = folha({
    titulo: novo ? 'Nova pessoa na equipe' : `Editar ${u.nome}`,
    corpo: `<form id="f-u">
      <label class="campo"><span>Nome</span><input type="text" name="nome" required value="${esc(u.nome || '')}"></label>
      <label class="campo"><span>E-mail (login e lembretes)</span><input type="email" name="email" required value="${esc(u.email || '')}"></label>
      <label class="campo"><span>Papel</span><select name="papel">${opcoes([['advogado', 'Advogado(a) — vê o que é dele no Início'], ['equipe', 'Equipe (estagiário, secretaria)'], ['chefe', 'Chefe — acompanha tudo e administra']], u.papel)}</select></label>
      <div class="grade g2"><label class="campo"><span>Nº da OAB</span><input type="text" name="oab_numero" value="${esc(u.oab_numero || '')}" inputmode="numeric"></label>
      <label class="campo"><span>UF da OAB</span><select name="oab_uf">${opcoesUF(u.oab_uf)}</select></label></div>
      <label class="campo"><span>${novo ? 'Senha provisória (mín. 8)' : 'Redefinir senha (opcional)'}</span><input type="text" name="senha" ${novo ? 'required minlength="8"' : ''} autocomplete="off"></label>
      ${novo ? '' : `<label class="check"><input type="checkbox" name="ativo" ${u.ativo ? 'checked' : ''}> Acesso ativo</label>`}</form>`,
    rodape: '<button class="btn" id="u-cancelar">Cancelar</button><button class="btn primario" id="u-ok">Salvar</button>',
  });
  const f = $('#f-u', el);
  $('#u-cancelar', el).onclick = fechar;
  $('#u-ok', el).onclick = tentar(async () => {
    if (!f.reportValidity()) return;
    const d = dadosForm(f);
    if (!d.senha) delete d.senha;
    if (novo) await api('POST', '/api/usuarios', d); else await api('PUT', `/api/usuarios/${u.id}`, d);
    await carregarUsuarios();
    fechar(); aviso('Equipe atualizada.'); aoSalvar?.();
  });
}

TELAS.equipe = async (tela) => {
  if (!ehChefe()) { tela.innerHTML = '<div class="cartao vazio">Apenas o chefe do escritório acessa esta área.</div>'; return; }
  await carregarUsuarios();
  tela.innerHTML = `<div class="topo"><h1>Equipe</h1><button class="btn primario" id="novo">${ICONE.mais1} Adicionar pessoa</button></div>
    <section class="cartao"><p class="suave" style="margin-top:0">Quem tem OAB cadastrada tem as publicações buscadas no DJEN todos os dias, na primeira entrada da equipe.</p>
    <ul class="lista">${estado.usuarios.map((u) => `<li><div class="item" data-u="${u.id}"><div class="corpo"><span class="titulo">${esc(u.nome)}</span><span class="sub">${esc(u.email)}${u.oab_numero ? ` · OAB ${esc(u.oab_numero)}/${esc(u.oab_uf)}` : ' · sem OAB'}</span></div>
      <div class="lado">${etq(u.papel === 'chefe' ? 'prazo_lancado' : '', PAPEIS[u.papel])}${u.ativo ? '' : etq('arquivada', 'Inativo')}</div></div></li>`).join('')}</ul></section>`;
  $('#novo').onclick = () => abrirUsuario(null, recarregar);
  $$('[data-u]', tela).forEach((el) => { el.onclick = () => abrirUsuario(estado.usuarios.find((u) => u.id === Number(el.dataset.u)), recarregar); });
};

// ---------------- Feriados ----------------
TELAS.feriados = async (tela, r) => {
  const ano = Number(r.q.get('ano')) || new Date().getFullYear();
  const f = await api('GET', `/api/feriados?ano=${ano}`);
  const DSEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const ds = (iso) => DSEM[new Date(`${iso}T12:00:00`).getDay()];
  tela.innerHTML = `<div class="topo"><h1>Feriados</h1>
      <div class="acoes"><a class="btn pequeno" href="#/feriados?ano=${ano - 1}">‹ ${ano - 1}</a><b>${ano}</b><a class="btn pequeno" href="#/feriados?ano=${ano + 1}">${ano + 1} ›</a></div></div>
    <p class="suave">A contagem de prazos já considera fins de semana, os feriados nacionais abaixo e o recesso forense de 20/12 a 20/01 (CPC art. 220). Cadastre os feriados estaduais, municipais e as suspensões de expediente do seu tribunal.</p>
    <div class="grade g2">
      <section class="cartao"><h2>Nacionais (automáticos)</h2><ul class="lista">${f.nacionais.map((x) => `<li class="item" style="cursor:default"><div class="corpo"><span class="titulo">${esc(x.descricao)}</span><span class="sub">${br(x.data)} · ${ds(x.data)}</span></div></li>`).join('')}</ul></section>
      <section class="cartao"><h2>Cadastrados pelo escritório</h2>
        <ul class="lista">${f.cadastrados.map((x) => `<li class="item" style="cursor:default"><div class="corpo"><span class="titulo">${esc(x.descricao)}</span><span class="sub">${x.recorrente ? `${br(x.data).slice(0, 5)} (todo ano)` : br(x.data)} · ${esc(x.abrangencia)}${x.uf ? ` · ${esc(x.uf)}` : ' · todas as UFs'}</span></div>${ehChefe() ? `<button class="btn pequeno perigo" data-fx="${x.id}">Excluir</button>` : ''}</li>`).join('') || '<li class="vazio">Nenhum cadastrado.</li>'}</ul>
        ${ehChefe() ? `<form id="f-fer" class="mt"><div class="grade g2">
          <label class="campo"><span>Data</span><input type="date" name="data" required></label>
          <label class="campo"><span>Descrição</span><input type="text" name="descricao" required placeholder="Ex.: Aniversário da cidade"></label>
          <label class="campo"><span>Abrangência</span><select name="abrangencia">${opcoes([['estadual', 'Estadual'], ['municipal', 'Municipal'], ['tribunal', 'Suspensão do tribunal'], ['nacional', 'Nacional']], 'municipal')}</select></label>
          <label class="campo"><span>UF</span><select name="uf">${opcoes(UFS.map((u) => [u, u]), '', 'Todas')}</select></label></div>
          <label class="check"><input type="checkbox" name="recorrente"> Repete todo ano</label>
          <button class="btn primario">Adicionar feriado</button></form>` : ''}
      </section></div>`;
  if ($('#f-fer')) $('#f-fer').onsubmit = tentar(async (e) => { e.preventDefault(); await api('POST', '/api/feriados', dadosForm(e.target)); aviso('Feriado cadastrado.'); recarregar(); });
  $$('[data-fx]', tela).forEach((b) => { b.onclick = tentar(async () => { await api('DELETE', `/api/feriados/${b.dataset.fx}`); recarregar(); }); });
};

// ---------------- Auditoria ----------------
const ACOES = {
  login: 'Entrou no sistema', login_falhou: 'Tentativa de login falhou', criou: 'Criou', alterou: 'Alterou', excluiu: 'Excluiu',
  conferiu_prazo: 'Conferiu prazo', pediu_busca_djen: 'Pediu busca no DJEN', djen_busca: 'Busca no DJEN', consultou_datajud: 'Consultou DataJud',
  anexou_documento: 'Anexou documento', baixou_documento: 'Baixou documento', excluiu_documento: 'Excluiu documento', gerou_documento: 'Gerou documento',
  alterou_acesso: 'Alterou acesso', visualizou_confidencial: 'Abriu processo confidencial', adicionou_parte: 'Adicionou parte', removeu_parte: 'Removeu parte',
  alterou_senha: 'Alterou a senha', alterou_configuracoes: 'Alterou configurações', configuracao_inicial: 'Configurou o escritório',
};
TELAS.auditoria = async (tela, r) => {
  if (!ehChefe()) { tela.innerHTML = '<div class="cartao vazio">Apenas o chefe do escritório acessa a auditoria.</div>'; return; }
  const params = new URLSearchParams();
  for (const k of ['usuario', 'entidade', 'de', 'ate']) if (r.q.get(k)) params.set(k, r.q.get(k));
  const lista = await api('GET', `/api/auditoria?${params}`);
  tela.innerHTML = `<div class="topo"><h1>Auditoria</h1></div>
    <form class="filtros" id="f-aud">
      <select name="usuario" style="max-width:200px">${opcoes(estado.usuarios.map((u) => [u.id, u.nome]), r.q.get('usuario'), 'Todas as pessoas')}</select>
      <select name="entidade" style="max-width:180px">${opcoes([['processo', 'Processos'], ['publicacao', 'Publicações'], ['evento', 'Agenda/prazos'], ['documento', 'Documentos'], ['modelo', 'Modelos'], ['contrato', 'Contratos'], ['contato', 'Contatos'], ['usuario', 'Equipe'], ['feriado', 'Feriados']], r.q.get('entidade'), 'Tudo')}</select>
      <input type="date" name="de" value="${esc(r.q.get('de') || '')}" style="max-width:170px"><input type="date" name="ate" value="${esc(r.q.get('ate') || '')}" style="max-width:170px">
      <button class="btn">Filtrar</button></form>
    <section class="cartao rolar"><table class="tabela"><thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Detalhes</th></tr></thead><tbody>
      ${lista.map((a) => `<tr><td style="white-space:nowrap">${brHora(a.criado_em)}</td><td>${esc(a.usuario_nome || 'Sistema')}</td><td>${esc(ACOES[a.acao] || a.acao)} ${a.entidade ? `<span class="suave">${esc(a.entidade)}${a.entidade_id ? ` #${a.entidade_id}` : ''}</span>` : ''}</td><td class="pequeno suave" style="max-width:380px;overflow-wrap:anywhere">${esc(a.detalhes || '')}</td></tr>`).join('') || '<tr><td colspan="4" class="vazio">Nenhum registro.</td></tr>'}
    </tbody></table></section>`;
  $('#f-aud').onsubmit = (e) => { e.preventDefault(); const d = dadosForm(e.target); const q = new URLSearchParams(); for (const [k, v] of Object.entries(d)) if (v) q.set(k, v); location.hash = `#/auditoria?${q}`; };
};

// ---------------- Escritório e perfil ----------------
TELAS.escritorio = async (tela) => {
  if (!ehChefe()) { tela.innerHTML = '<div class="cartao vazio">Apenas o chefe do escritório acessa esta área.</div>'; return; }
  const c = await api('GET', '/api/config');
  tela.innerHTML = `<div class="topo"><h1>Escritório</h1></div>
    <div class="grade g2"><form class="cartao" id="f-esc"><h2>Dados usados nos documentos</h2>
      <label class="campo"><span>Nome do escritório</span><input type="text" name="escritorio_nome" value="${esc(c.escritorio_nome)}"></label>
      <label class="campo"><span>Endereço profissional</span><input type="text" name="escritorio_endereco" value="${esc(c.escritorio_endereco)}"></label>
      <label class="campo"><span>Cidade (local e foro dos documentos)</span><input type="text" name="escritorio_cidade" value="${esc(c.escritorio_cidade)}"></label>
      <div class="grade g2"><label class="campo"><span>E-mail</span><input type="email" name="escritorio_email" value="${esc(c.escritorio_email)}"></label>
      <label class="campo"><span>Telefone</span><input type="text" name="escritorio_telefone" value="${esc(c.escritorio_telefone)}"></label></div>
      <button class="btn primario">Salvar</button></form>
    <section class="cartao"><h2>Lembretes por e-mail</h2>
      <p>${c.smtp_configurado ? etq('ok', 'Envio configurado') : etq('atrasado', 'SMTP não configurado')}</p>
      <p class="suave pequeno">${c.smtp_configurado ? 'Os lembretes da agenda são enviados ao e-mail do responsável, na antecedência escolhida em cada item.' : 'Para enviar lembretes, configure no servidor as variáveis SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS e SMTP_FROM (veja o README). Enquanto isso, os lembretes ficam registrados abaixo.'}</p>
      <ul class="lista">${(c.emails || []).map((m) => `<li class="item" style="cursor:default"><div class="corpo"><span class="titulo">${esc(m.assunto)}</span><span class="sub">${esc(m.para)} · ${brHora(m.criado_em)}${m.erro ? ` · ${esc(m.erro)}` : ''}</span></div>${etq(m.status === 'enviado' ? 'ok' : 'atrasado', m.status === 'enviado' ? 'Enviado' : 'Não enviado')}</li>`).join('') || '<li class="vazio">Nenhum lembrete ainda.</li>'}</ul></section></div>`;
  $('#f-esc').onsubmit = tentar(async (e) => { e.preventDefault(); const d = dadosForm(e.target); await api('PUT', '/api/config', d); estado.escritorio = d.escritorio_nome || ''; aviso('Dados do escritório salvos.'); });
};

TELAS.perfil = async (tela) => {
  const u = estado.usuario;
  tela.innerHTML = `<div class="topo"><h1>Meu perfil</h1><button class="btn" id="sair2">${ICONE.sair} Sair</button></div>
    <div class="grade g2"><section class="cartao"><dl class="dados"><dt>Nome</dt><dd>${esc(u.nome)}</dd><dt>E-mail</dt><dd>${esc(u.email)}</dd><dt>Papel</dt><dd>${PAPEIS[u.papel]}</dd><dt>OAB</dt><dd>${u.oab_numero ? `${esc(u.oab_numero)}/${esc(u.oab_uf)}` : 'Não cadastrada'}</dd></dl>
      <p class="suave pequeno">${ehChefe() ? 'Altere sua OAB em <a href="#/equipe">Equipe</a>.' : 'Para alterar a OAB ou o e-mail, fale com o chefe do escritório.'}</p></section>
    <form class="cartao" id="f-senha"><h2>Trocar senha</h2>
      <label class="campo"><span>Senha atual</span><input type="password" name="senha_atual" required autocomplete="current-password"></label>
      <label class="campo"><span>Nova senha (mín. 8)</span><input type="password" name="senha_nova" required minlength="8" autocomplete="new-password"></label>
      <button class="btn primario">Trocar senha</button></form></div>
    <p class="suave pequeno">Para instalar no iPhone: abra no Safari, toque em Compartilhar e depois em “Adicionar à Tela de Início”. No Android, use o menu do Chrome → “Instalar app”.</p>`;
  $('#sair2').onclick = sair;
  $('#f-senha').onsubmit = tentar(async (e) => { e.preventDefault(); await api('PUT', '/api/eu', dadosForm(e.target)); e.target.reset(); aviso('Senha alterada.'); });
};

TELAS.mais = async (tela) => {
  const itens = [['contatos', 'Contatos', 'contatos'], ['modelos', 'Modelos e contratos', 'modelos'], ...MENU_ESCRITORIO.filter((m) => !m[3] || ehChefe())];
  tela.innerHTML = `<div class="topo"><h1>Mais</h1></div>
    <section class="cartao"><ul class="lista">${itens.map(([r, t, i]) => `<li><a class="item" href="#/${r}" style="align-items:center"><span style="width:24px;color:var(--ouro)">${ICONE[i]}</span><span class="corpo titulo">${t}</span><span class="suave">›</span></a></li>`).join('')}
      <li><a class="item" href="#" id="sair3" style="align-items:center"><span style="width:24px;color:var(--vermelho)">${ICONE.sair}</span><span class="corpo titulo">Sair</span></a></li></ul></section>
    <p class="suave pequeno" style="text-align:center">${esc(estado.usuario.nome)} · ${PAPEIS[estado.usuario.papel]}<br>Jurídico Fácil</p>`;
  $('#sair3').onclick = (e) => { e.preventDefault(); sair(); };
};

iniciar();
