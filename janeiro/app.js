/* Audácia · quiz de janeiro · o app da página.
 *
 * Todo texto vem de quiz.config.js e toda regra de logica/motor.js (os dois são copiados pra cá pelo
 * montar.mjs; o original fica na raiz da pasta do quiz).
 *
 * Eventos no rastreador da Audácia (com as UTMs da URL), todos com properties.quiz = 'janeiro':
 * pageview (o tracker.js manda sozinho), quiz_iniciado, quiz_resposta (cada pergunta: mostra onde
 * as pessoas param), quiz_concluido, quiz_checklist_pdf, quiz_compartilhar, quiz_conversa e
 * lead_capturado (gravado pelo SERVIDOR, quando o lead entra).
 */
import cfg from './quiz.config.js?v=bf7b7f5f';
import * as M from './logica/motor.js?v=bf7b7f5f';

const RT = window.QUIZ_RUNTIME || {};
const TRACKER = window.AUDACIA_TRACKER || {};
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const CHAVE = 'audacia-quiz-janeiro-v1';
const LETRAS = 'ABCDEFG';
const SEQ = cfg.ordem;
const TOTAL = SEQ.length;
const calmo = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const espera = (ms) => new Promise((r) => setTimeout(r, calmo() ? 0 : ms));
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

/* ── estado (sobrevive a recarregar a aba, não a fechar) ── */
let estado = carregar() || novo();
function novo() {
  return { sessao: uuid(), respostas: {}, pos: 0, tela: 'abertura', iniciou: false, concluiu: false, enviado: false, conversa: null, capitulos: [] };
}
function carregar() { try { return JSON.parse(sessionStorage.getItem(CHAVE)); } catch (_) { return null; } }
function salvar() { try { sessionStorage.setItem(CHAVE, JSON.stringify(estado)); } catch (_) { /* aba privada */ } }
function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/* as palavras que mudam com o tipo de negócio */
const vars = (extra) => M.varsDe(cfg, estado.respostas, extra);
const t = (texto, extra) => M.aplicar(texto, vars(extra));

/* ── eventos ── */
function utms() {
  const o = {};
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid']) {
    const v = params.get(k);
    if (v) o[k] = v;
  }
  return o;
}
function visitorId() {
  const m = document.cookie.match(/(?:^|;\s*)audacia_vid=([^;]+)/);
  return m ? m[1] : null;
}
function evento(tipo, props = {}) {
  try {
    window.gtag && window.gtag('event', tipo, props);
    window.fbq && window.fbq('trackCustom', tipo, props);
  } catch (_) { /* medição nunca derruba o quiz */ }
  const vid = visitorId();
  if (!vid || !TRACKER.endpoint) return;
  const corpo = JSON.stringify({
    visitor_id: vid, event_type: tipo, url: location.href, path: location.pathname, title: document.title,
    referrer: document.referrer || '', ...utms(),
    properties: { quiz: 'janeiro', sessao: estado.sessao, ...props },
  });
  try {
    fetch(TRACKER.endpoint + '?key=' + encodeURIComponent(TRACKER.key), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corpo, keepalive: true, mode: 'cors', credentials: 'omit',
    }).catch(() => {});
  } catch (_) { /* idem */ }
}
function vibrar() { try { navigator.vibrate && navigator.vibrate(8); } catch (_) { /* nem todo celular */ } }

/* ── telas ── */
function mostrar(tela, foco) {
  document.querySelectorAll('.tela').forEach((el) => {
    const on = el.dataset.tela === tela;
    el.hidden = !on;
    el.classList.remove('entra', 'animar', 'saindo');
    if (on) { void el.offsetWidth; el.classList.add('entra'); }
  });
  document.body.dataset.tela = tela;
  estado.tela = tela;
  salvar();
  $('voltar').hidden = !['pergunta', 'captura', 'capitulo'].includes(tela);
  window.scrollTo(0, 0);
  if (foco) requestAnimationFrame(() => $(foco)?.focus({ preventScroll: true }));
}

/* ── texto: pontuação apertada e acento amarelo ── */
function comPontuacao(texto) {
  /* o ponto, a vírgula e a interrogação da Plus Jakarta a 800 ficam soltos da palavra: vão apertados */
  const nos = [];
  String(texto).split(/(?<=\p{L})([.,?!])/u).forEach((parte, i) => {
    if (i % 2) {
      const s = document.createElement('span');
      s.className = 'pontuacao';
      s.textContent = parte;
      nos.push(s);
    } else if (parte) nos.push(document.createTextNode(parte));
  });
  return nos;
}
function textoComAcento(el, texto, acento) {
  el.textContent = '';
  const i = acento ? texto.indexOf(acento) : -1;
  if (i < 0) { el.append(...comPontuacao(texto)); return; }
  const s = document.createElement('span');
  s.className = 'acento';
  s.textContent = acento;
  const resto = texto.slice(i + acento.length);
  const pont = resto.match(/^[.,?!]/);
  const fim = [];
  if (pont) {
    const q = document.createElement('span');
    q.className = 'pontuacao';
    q.textContent = pont[0];
    fim.push(q, ...comPontuacao(resto.slice(1)));
  } else fim.push(...comPontuacao(resto));
  el.append(...comPontuacao(texto.slice(0, i)), s, ...fim);
}

/* Quebra o texto em palavras que sobem de máscara, linha por linha (stagger de 115ms por linha).
 * Junta numa palavra só o que não tem espaço no meio (palavra + pontuação apertada). */
function emLinhas(el, atraso = 0) {
  const pedacos = [];
  let atual = null;
  const fecha = () => { if (atual) { pedacos.push(atual); atual = null; } };
  for (const n of [...el.childNodes]) {
    if (n.nodeType === 3) {
      n.textContent.split(/(\s+)/).forEach((p) => {
        if (!p) return;
        if (/^\s+$/.test(p)) { fecha(); pedacos.push(' '); } else { atual = atual || []; atual.push(document.createTextNode(p)); }
      });
    } else { atual = atual || []; atual.push(n); }
  }
  fecha();
  el.textContent = '';
  const palavras = [];
  for (const p of pedacos) {
    if (p === ' ') { el.append(' '); continue; }
    const fora = document.createElement('span');
    fora.className = 'pal';
    const dentro = document.createElement('span');
    dentro.append(...p);
    fora.append(dentro);
    el.append(fora);
    palavras.push(fora);
  }
  let linha = -1;
  let topo = null;
  for (const w of palavras) {
    if (topo === null || Math.abs(w.offsetTop - topo) > 4) { linha += 1; topo = w.offsetTop; }
    w.style.setProperty('--i', linha);
    w.style.setProperty('--atraso', atraso + 'ms');
  }
  return linha + 1;
}

/* número que corre até o valor (pra cifra do resultado e as horas) */
function correr(el, de, ate, ms, formato = String) {
  if (calmo() || ms <= 0) { el.textContent = formato(ate); return; }
  const t0 = performance.now();
  const passo = (agora) => {
    const p = Math.min(1, (agora - t0) / ms);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = formato(Math.round(de + (ate - de) * e));
    if (p < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

/* ── abertura ── */
function montarAbertura() {
  const a = cfg.abertura;
  textoComAcento($('abertura-titulo'), a.titulo, a.destaque);
  $('abertura-apoio').textContent = a.apoio;
  const linha = $('abertura-linha');
  linha.textContent = '';
  a.linha.split('·').map((x) => x.trim()).filter(Boolean).forEach((x, i) => {
    if (i) linha.append(document.createElement('b'));
    const s = document.createElement('span');
    s.textContent = x;
    linha.append(s);
  });
  $('comecar-txt').textContent = a.botao;
  montarContagem();
}

/* "Faltam 51 dias pra janeiro", com os dígitos rolando como um odômetro */
function montarContagem() {
  const a = cfg.abertura;
  const el = $('contagem');
  const dias = M.diasPraJaneiro();
  if (dias <= 0) { el.textContent = a.contagemPassou; return; }
  if (dias === 1) { el.textContent = a.contagemUmDia; return; }
  const [antes, depois] = a.contagem.split('{dias}');
  el.textContent = '';
  const odo = document.createElement('span');
  odo.className = 'odometro';
  odo.setAttribute('aria-label', String(dias));
  const digitos = String(dias).split('');
  digitos.forEach((d, i) => {
    const col = document.createElement('span');
    col.className = 'odometro-col';
    col.setAttribute('aria-hidden', 'true');
    const pilha = document.createElement('span');
    for (let k = 0; k < 20; k++) {
      const b = document.createElement('b');
      b.textContent = String(k % 10);
      pilha.append(b);
    }
    pilha.style.setProperty('--atraso', (digitos.length - 1 - i) * 140 + 'ms');
    col.append(pilha);
    odo.append(col);
    pilha.dataset.alvo = String(10 + Number(d));
  });
  el.append(antes, odo, depois);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    odo.querySelectorAll('.odometro-col > span').forEach((p) => {
      p.style.transform = `translateY(-${Number(p.dataset.alvo) * 1.2}em)`;
    });
  }));
}

/* a entrada da abertura: espera a fonte (as linhas só se medem com a fonte certa) */
let aberturaPronta = false;
async function animarAbertura() {
  const tela = document.querySelector('.tela-abertura');
  if (aberturaPronta) { tela.classList.remove('animar'); void tela.offsetWidth; tela.classList.add('animar'); return; }
  aberturaPronta = true;
  await Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 700))]);
  const n = emLinhas($('abertura-titulo'), 120);
  $('abertura-apoio').classList.add('surge');
  $('abertura-apoio').style.setProperty('--atraso', 120 + n * 115 + 120 + 'ms');
  document.querySelector('.abertura-pe').classList.add('surge');
  document.querySelector('.abertura-pe').style.setProperty('--atraso', 120 + n * 115 + 280 + 'ms');
  tela.classList.add('animar');
}

/* ── progresso em quadradinhos ── */
function montarProgresso() {
  const box = $('progresso-pontos');
  box.textContent = '';
  box.setAttribute('aria-valuemax', String(TOTAL));
  let grupo = null;
  let pilar;
  SEQ.forEach((id, i) => {
    const p = M.pilarDe(cfg, id) || '_';
    if (p !== pilar) {
      grupo = document.createElement('span');
      grupo.className = 'progresso-grupo';
      box.append(grupo);
      pilar = p;
    }
    const q = document.createElement('i');
    q.dataset.i = String(i);
    grupo.append(q);
    grupo.style.setProperty('--n', grupo.children.length);
  });
}
function atualizarProgresso(pos, popar) {
  document.querySelectorAll('#progresso-pontos i').forEach((q) => {
    const i = Number(q.dataset.i);
    q.classList.toggle('feito', i < pos);
    q.classList.toggle('agora', i === pos);
    q.classList.remove('pop');
    if (popar && i === pos - 1) { void q.offsetWidth; q.classList.add('pop'); }
  });
  $('progresso-pontos').setAttribute('aria-valuenow', String(pos + 1));
  const id = SEQ[pos];
  const p = cfg.perguntas[id];
  const pilar = p.pilar;
  /* só o nome da parte: "Parte 1 de 3 ·" junto cortava no celular, e os grupos de quadradinhos já dizem a parte */
  $('progresso-parte').textContent = pilar ? cfg.pilares[pilar].nome : p.rotulo || '';
  $('progresso-n').textContent = `${pos + 1} de ${TOTAL}`;
}

/* ── capítulo (a abertura de cada parte) ── */
let capituloTimer = null;
function mostrarCapitulo(pilar) {
  const idx = M.PILARES.indexOf(pilar);
  const c = cfg.pilares[pilar];
  mostrar('capitulo', 'capitulo');
  $('capitulo-partes').querySelectorAll('i').forEach((q, i) => {
    q.className = i < idx ? 'feito' : i === idx ? 'agora' : '';
  });
  $('capitulo-n').textContent = `Parte ${idx + 1} de 3`;
  const nome = $('capitulo-nome');
  nome.textContent = '';
  nome.append(...comPontuacao(c.nome + '.'));
  $('capitulo-quando').textContent = c.quando;
  $('capitulo-frase').textContent = t(c.capitulo);
  const n = emLinhas(nome, 150);
  for (const [el, a] of [[$('capitulo-n'), 60], [$('capitulo-quando'), 150 + n * 115 + 80], [$('capitulo-frase'), 150 + n * 115 + 220], [document.querySelector('.capitulo-seguir'), 150 + n * 115 + 420]]) {
    el.classList.add('surge');
    el.style.setProperty('--atraso', a + 'ms');
  }
  const tela = document.querySelector('.tela-capitulo');
  const botao = $('capitulo');
  botao.classList.remove('correndo');
  const ms = 3200 + Math.min(1600, c.capitulo.length * 12);
  botao.style.setProperty('--tempo', ms + 'ms');
  requestAnimationFrame(() => {
    tela.classList.add('animar');
    void botao.offsetWidth;
    botao.classList.add('correndo');
  });
  clearTimeout(capituloTimer);
  capituloTimer = setTimeout(sairCapitulo, ms + 600);
  if (!estado.capitulos.includes(pilar)) estado.capitulos.push(pilar);
  salvar();
}
async function sairCapitulo() {
  clearTimeout(capituloTimer);
  if (estado.tela !== 'capitulo') return;
  document.querySelector('.tela-capitulo').classList.add('saindo');
  await espera(300);
  if (estado.tela !== 'capitulo') return;
  abrirPergunta('dir');
}

/* ── pergunta ── */
function abrirPergunta(dir) {
  if (estado.tela !== 'pergunta') mostrar('pergunta', 'pergunta-titulo');
  renderPergunta(dir);
}
function renderPergunta(dir = 'dir', popar = false) {
  const id = SEQ[estado.pos];
  const p = cfg.perguntas[id];
  atualizarProgresso(estado.pos, popar);

  const box = $('pergunta');
  box.classList.remove('entra-dir', 'entra-esq', 'sai-esq', 'sai-dir');
  void box.offsetWidth;
  box.classList.add(dir === 'esq' ? 'entra-esq' : 'entra-dir');
  $('pergunta-titulo').textContent = t(p.titulo);

  const opcoes = $('opcoes');
  opcoes.textContent = '';
  opcoes.classList.remove('decidido');
  const numero = $('numero');
  if (p.tipo === 'numero') {
    opcoes.hidden = true;
    numero.hidden = false;
    montarNumero(id, p);
  } else {
    opcoes.hidden = false;
    numero.hidden = true;
    p.opcoes.forEach((o, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'opcao';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(estado.respostas[id] === o.id));
      b.style.setProperty('--i', i);
      const l = document.createElement('span');
      l.className = 'letra';
      l.innerHTML = CHECK;
      l.prepend(LETRAS[i]);
      const tx = document.createElement('span');
      tx.textContent = t(o.texto);
      b.append(l, tx);
      b.addEventListener('click', (e) => responder(id, o.id, b, e));
      opcoes.append(b);
    });
  }
  /* a primeira pergunta sobe sem saída da anterior; foco no título pra leitor de tela */
  $('pergunta-titulo').focus({ preventScroll: true });
}

let travado = false;
async function responder(id, valor, botao, ev) {
  if (travado) return;
  travado = true;
  vibrar();
  if (botao) {
    const r = botao.getBoundingClientRect();
    const x = ev && ev.clientX ? ev.clientX - r.left : r.width / 2;
    const y = ev && ev.clientY ? ev.clientY - r.top : r.height / 2;
    botao.style.setProperty('--x', x + 'px');
    botao.style.setProperty('--y', y + 'px');
    document.querySelectorAll('.opcao').forEach((b) => b.setAttribute('aria-checked', String(b === botao)));
    botao.classList.add('escolhida');
    $('opcoes').classList.add('decidido');
  }
  estado.respostas[id] = valor;
  if (id === 'T1') estado.capitulos = []; // tipo novo: os capítulos falam com as palavras novas
  evento('quiz_resposta', { pergunta: id, resposta: valor, n: estado.pos + 1 });
  salvar();
  await espera(botao ? 480 : 160);
  $('pergunta').classList.add('sai-esq');
  await espera(200);
  travado = false;
  avancar();
}

function avancar() {
  if (estado.pos >= TOTAL - 1) {
    concluir();
    return;
  }
  estado.pos += 1;
  salvar();
  const id = SEQ[estado.pos];
  const pilar = M.pilarDe(cfg, id);
  const anterior = M.pilarDe(cfg, SEQ[estado.pos - 1]);
  atualizarProgresso(estado.pos, true);
  if (pilar && pilar !== anterior && !estado.capitulos.includes(pilar)) { mostrarCapitulo(pilar); return; }
  renderPergunta('dir', true);
}

function concluir() {
  const { completo } = M.sequencia(cfg, estado.respostas);
  if (!completo) {
    /* alguma ficou pra trás (voltou e pulou): volta pra primeira sem resposta */
    estado.pos = SEQ.findIndex((id) => !M.respostaValida(cfg, id, estado.respostas[id]));
    salvar();
    abrirPergunta('esq');
    return;
  }
  if (!estado.concluiu) {
    estado.concluiu = true;
    const r = M.calcular(cfg, estado.respostas);
    evento('quiz_concluido', { pct: r.pct, faixa: r.faixa, furo: r.furo });
  }
  salvar();
  irCaptura();
}

/* ── a pergunta de número ── */
function montarNumero(id, p) {
  const trilho = $('numero-trilho');
  trilho.min = String(p.minimo);
  trilho.max = String(p.maximo);
  const salvo = estado.respostas[id];
  trilho.value = String(salvo && salvo !== 'nao_sei' ? salvo : p.inicial);
  $('numero-apoio').textContent = t(p.apoio);
  $('numero-sufixo').textContent = p.sufixo;
  $('numero-seguir-txt').textContent = p.botao;
  $('numero-naosei').textContent = p.naoSei;
  $('numero-seguir').classList.remove('indo');
  pintarNumero(p, false);
}
function pintarNumero(p, bater = true) {
  const trilho = $('numero-trilho');
  const v = Number(trilho.value);
  const pct = ((v - p.minimo) / (p.maximo - p.minimo)) * 100;
  trilho.style.setProperty('--cheio', pct + '%');
  trilho.setAttribute('aria-valuetext', `${v}${v >= p.maximo ? ' ou mais' : ''} ${p.sufixo}`);
  const valor = $('numero-valor');
  valor.textContent = v >= p.maximo ? `${v}+` : String(v);
  if (bater && !calmo()) { valor.classList.remove('bate'); void valor.offsetWidth; valor.classList.add('bate'); }
  const min = cfg.conta.minutosPorConversa;
  const frase = t(p.conta, { min, horas: '§' });
  const [a, b] = frase.split('§');
  const el = $('numero-conta');
  el.textContent = '';
  const forte = document.createElement('b');
  forte.textContent = M.horasTexto(v * min);
  el.append(a, forte, b || '');
}
function ligarNumero() {
  const p = () => cfg.perguntas[SEQ[estado.pos]];
  const trilho = $('numero-trilho');
  trilho.addEventListener('input', () => pintarNumero(p()));
  const passo = (d) => {
    const q = p();
    trilho.value = String(Math.min(q.maximo, Math.max(q.minimo, Number(trilho.value) + d)));
    pintarNumero(q);
    vibrar();
  };
  $('numero-menos').addEventListener('click', () => passo(-1));
  $('numero-mais').addEventListener('click', () => passo(1));
  $('numero-seguir').addEventListener('click', () => {
    $('numero-seguir').classList.add('indo');
    responder(SEQ[estado.pos], String(trilho.value), null);
  });
  $('numero-naosei').addEventListener('click', () => responder(SEQ[estado.pos], 'nao_sei', null));
}

/* ── mosaico: um quadradinho por resposta que vale ponto, agrupado pelas partes ── */
function montarMosaico(box, status) {
  box.textContent = '';
  let i = 0;
  for (const pilar of M.PILARES) {
    const g = document.createElement('span');
    g.className = 'mosaico-grupo';
    for (const id of M.pontuaveis(cfg).filter((x) => cfg.perguntas[x].pilar === pilar)) {
      const q = document.createElement('i');
      if (status) q.className = status[id];
      q.style.setProperty('--i', i++);
      g.append(q);
    }
    box.append(g);
  }
}

/* ── captura ── */
function montarCaptura() {
  const c = cfg.captura;
  $('l-nome').textContent = c.campos.nome;
  $('l-whatsapp').textContent = c.campos.whatsapp;
  $('l-cidade').textContent = c.campos.cidade;
  $('l-alunos').textContent = c.campos.alunos;
  $('l-unidades').textContent = c.campos.unidades;
  $('l-conversa').textContent = c.campos.conversa;
  $('l-autoriza').textContent = c.autorizacao;
  $('enviar-txt').textContent = c.botao;
  const chips = (box, nome, lista) => {
    box.textContent = '';
    lista.forEach((item, i) => {
      const valor = typeof item === 'string' ? item : item.id;
      const texto = typeof item === 'string' ? item : item.texto;
      const l = document.createElement('label');
      l.className = 'faixa';
      const inp = document.createElement('input');
      inp.type = 'radio';
      inp.name = nome;
      inp.value = valor;
      inp.id = `${nome}-${i}`;
      const s = document.createElement('span');
      s.textContent = texto;
      l.append(inp, s);
      box.append(l);
    });
  };
  chips($('f-alunos'), 'alunos', c.alunos);
  chips($('f-unidades'), 'unidades', c.unidades);
  chips($('f-conversa'), 'conversa', c.conversa);
  $('form').addEventListener('change', (e) => {
    if (e.target.type === 'radio') { vibrar(); e.target.closest('.faixas')?.classList.remove('invalido'); }
  });
  $('f-whatsapp').addEventListener('input', (e) => { e.target.value = mascara(e.target.value); });
  $('form').addEventListener('submit', enviar);
}
function textosCaptura() {
  const c = cfg.captura;
  const tit = $('captura-titulo');
  tit.textContent = '';
  tit.append(...comPontuacao(t(c.titulo)));
  $('l-empresa').textContent = t(c.campos.empresa);
}

function mascara(v) {
  let d = v.replace(/\D/g, '');
  if (d.startsWith('55') && d.length > 11) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length <= 2) return d.length ? '(' + d : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

function irCaptura() {
  textosCaptura();
  const r = M.calcular(cfg, estado.respostas);
  montarMosaico($('mosaico-previa'), r.status);
  mostrar('captura', 'captura-titulo');
}

async function enviar(e) {
  e.preventDefault();
  const c = cfg.captura;
  const nome = $('f-nome').value.trim();
  const zap = $('f-whatsapp').value.replace(/\D/g, '');
  const empresa = $('f-empresa').value.trim();
  const cidade = $('f-cidade').value.trim();
  const marcado = (n) => document.querySelector(`input[name="${n}"]:checked`)?.value || '';
  const alunos = marcado('alunos');
  const unidades = marcado('unidades');
  const conversa = marcado('conversa');
  const autorizou = $('f-autoriza').checked;

  const invalidos = [];
  const marca = (el, ruim) => { el.setAttribute('aria-invalid', String(ruim)); if (ruim) invalidos.push(el); };
  marca($('f-nome'), nome.length < 2);
  marca($('f-whatsapp'), !(zap.length === 10 || zap.length === 11) || /^(\d)\1+$/.test(zap));
  marca($('f-empresa'), empresa.length < 2);
  for (const [g, v] of [['g-alunos', alunos], ['g-unidades', unidades]]) {
    $(g).classList.toggle('invalido', !v);
    if (!v) invalidos.push($(g).querySelector('input'));
  }
  $('f-autoriza').closest('.autoriza').classList.toggle('invalido', !autorizou);
  if (!autorizou) invalidos.push($('f-autoriza'));
  const erro = $('form-erro');
  if (invalidos.length) {
    erro.hidden = false;
    erro.textContent = !autorizou && invalidos.length === 1 ? 'Falta marcar a autorização.' : 'Confira os campos marcados.';
    const btn = $('enviar');
    btn.classList.remove('treme');
    void btn.offsetWidth;
    btn.classList.add('treme');
    invalidos[0].focus();
    return;
  }
  erro.hidden = true;

  const contato = { nome, whatsapp: zap, empresa, cidade, alunos, unidades, conversa: conversa || null, autorizou };
  $('enviar').setAttribute('aria-busy', 'true');
  const montando = animarCalculo();
  try {
    const envio = fetch(RT.servidor, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessao: estado.sessao, visitor_id: visitorId(), respostas: estado.respostas, contato,
        pagina: location.origin + location.pathname, url: location.href, referrer: document.referrer || '', ...utms(),
      }),
    }).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.erro || 'falhou');
      return j;
    });
    await Promise.all([envio, montando]);
    estado.enviado = true;
    estado.conversa = conversa || null;
    estado.contato = { nome, empresa };
    salvar();
    try {
      window.fbq && window.fbq('track', 'Lead');
      window.gtag && window.gtag('event', 'generate_lead');
    } catch (_) { /* idem */ }
    irResultado(true);
  } catch (_) {
    await montando.catch(() => {});
    mostrar('captura');
    erro.hidden = false;
    erro.textContent = c.erro;
  } finally {
    $('enviar').removeAttribute('aria-busy');
  }
}

/* "Montando o seu resultado": os quadradinhos acendem um a um com a cor da resposta */
async function animarCalculo() {
  const r = M.calcular(cfg, estado.respostas);
  mostrar('calculo');
  $('calculo-txt').textContent = cfg.captura.calculando;
  const box = $('mosaico-calculo');
  montarMosaico(box, null);
  const qs = [...box.querySelectorAll('i')];
  const ids = M.pontuaveis(cfg);
  for (let i = 0; i < qs.length; i++) {
    await espera(120);
    qs[i].className = r.status[ids[i]] + ' liga';
  }
  await espera(420);
}

/* ── resultado ── */
function irResultado(chegando = false) {
  const r = M.calcular(cfg, estado.respostas);
  const R = cfg.resultado;
  const faixa = cfg.faixas.find((f) => f.id === r.faixa);

  /* a cifra e o diagnóstico */
  $('r-pct-rotulo').textContent = R.rotuloPronto;
  const tit = $('r-titulo');
  tit.textContent = '';
  tit.append(...comPontuacao(t(faixa.titulo)));
  $('r-texto').textContent = t(faixa.texto);

  /* o mapa: as três partes */
  $('r-rotulo-mapa').textContent = R.rotuloMapa;
  const box = $('pilares');
  box.textContent = '';
  box.classList.remove('cascata');
  let qi = 0;
  for (const pilar of M.PILARES) {
    const c = cfg.pilares[pilar];
    const x = r.pilares[pilar];
    const furo = pilar === r.furo;
    const el = document.createElement('div');
    el.className = 'pilar' + (furo ? ' furo' : '');
    if (furo) {
      const selo = document.createElement('span');
      selo.className = 'pilar-selo';
      selo.textContent = R.seloFuro;
      el.append(selo);
    }
    const nome = document.createElement('span');
    nome.className = 'pilar-nome';
    nome.textContent = c.nome;
    const pct = document.createElement('span');
    pct.className = 'pilar-pct';
    pct.innerHTML = `<span></span><small>%</small>`;
    pct.firstChild.textContent = String(Math.max(R.minimoExibido || 0, x.pct));
    const quando = document.createElement('span');
    quando.className = 'pilar-quando';
    quando.textContent = c.quando;
    const pontos = document.createElement('span');
    pontos.className = 'pilar-pontos';
    pontos.setAttribute('aria-hidden', 'true');
    for (const id of M.pontuaveis(cfg).filter((q) => cfg.perguntas[q].pilar === pilar)) {
      const q = document.createElement('i');
      q.className = r.status[id];
      q.style.setProperty('--i', qi++);
      pontos.append(q);
    }
    el.append(nome, pct, quando, pontos);
    if (furo) {
      const v = document.createElement('p');
      v.className = 'pilar-vaza';
      v.textContent = t(c.vaza);
      el.append(v);
    }
    box.append(el);
  }
  const leg = $('legenda');
  leg.textContent = '';
  for (const k of ['feito', 'metade', 'falta']) {
    const s = document.createElement('span');
    s.innerHTML = `<i class="${k}"></i>`;
    s.append(R.legenda[k]);
    leg.append(s);
  }

  /* o que mais pesa */
  const blocoA = $('r-achados');
  blocoA.hidden = !r.achados.length;
  $('r-rotulo-achados').textContent = faixa.rotuloAchados;
  const lista = $('achados');
  lista.textContent = '';
  for (const a of r.achados) {
    const li = document.createElement('li');
    li.textContent = t(a.texto) + '.';
    lista.append(li);
  }
  $('achados-fecho').textContent = t(faixa.fechoAchados);
  $('achados-fecho').hidden = !faixa.fechoAchados;

  montarConta(r);
  montarChecklist(r);
  montarFecho();

  mostrar('resultado', 'r-titulo');
  const tela = document.querySelector('.tela-resultado');
  const n = emLinhas(tit, 700);
  $('r-texto').classList.add('surge');
  $('r-texto').style.setProperty('--atraso', 700 + n * 115 + 140 + 'ms');
  requestAnimationFrame(() => tela.classList.add('animar'));
  correr($('r-pct'), 0, Math.max(R.minimoExibido || 0, r.pct), chegando ? 1500 : 900);

  /* os quadradinhos do mapa enchem quando entram na tela */
  const obs = new IntersectionObserver((linhas) => {
    if (linhas.some((l) => l.isIntersecting)) { box.classList.add('cascata'); obs.disconnect(); }
  }, { threshold: 0.25 });
  obs.observe(box);
}

/* a conta do WhatsApp, com os três cenários de janeiro */
function montarConta(r) {
  const C = cfg.conta;
  const box = $('conta');
  $('conta-rotulo').textContent = C.rotulo;
  const hoje = $('conta-hoje');
  hoje.textContent = '';
  if (!r.conta.sabe) {
    box.classList.add('nao-sabe');
    hoje.textContent = t(C.naoSei);
    return;
  }
  box.classList.remove('nao-sabe');
  const frase = t(C.hoje, { n: '§n', min: C.minutosPorConversa, horas: '§h' });
  frase.split(/(§n|§h)/).forEach((p) => {
    if (p === '§n' || p === '§h') {
      const b = document.createElement('b');
      b.textContent = p === '§n' ? `${r.conta.n}${r.conta.n >= cfg.perguntas.A0.maximo ? ' ou mais' : ''}` : M.horasTexto(r.conta.minutosHoje);
      hoje.append(b);
    } else hoje.append(p);
  });
  $('conta-pergunta').textContent = C.pergunta + ':';
  $('conta-janeiro').textContent = C.janeiro;
  const quem = C.quem[r.conta.quem];
  $('conta-quem').textContent = quem ? t(quem) : '';
  const cen = $('conta-cenarios');
  cen.textContent = '';
  const marcaPilula = document.createElement('span');
  marcaPilula.className = 'conta-marca';
  cen.append(marcaPilula);
  const horas = $('conta-horas');
  let atual = 0;
  const escolher = (id, animar = true) => {
    cen.querySelectorAll('.cenario').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.id === id)));
    const b = cen.querySelector(`[data-id="${id}"]`);
    marcaPilula.style.width = b.offsetWidth + 'px';
    marcaPilula.style.transform = `translateX(${b.offsetLeft}px)`;
    const alvo = r.conta.cenarios[id];
    correr(horas, atual, alvo, animar ? 700 : 0, M.horasTexto);
    atual = alvo;
  };
  for (const c of C.cenarios) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cenario';
    b.setAttribute('role', 'radio');
    b.dataset.id = c.id;
    b.textContent = c.texto;
    b.addEventListener('click', () => { vibrar(); escolher(c.id); });
    cen.append(b);
  }
  horas.textContent = M.horasTexto(r.conta.cenarios[C.cenarioInicial]);
  atual = r.conta.cenarios[C.cenarioInicial];
  /* a pílula só sabe a largura depois que a tela aparece */
  requestAnimationFrame(() => requestAnimationFrame(() => escolher(C.cenarioInicial, false)));
  const obs = new IntersectionObserver((l) => {
    if (l.some((x) => x.isIntersecting)) { correr(horas, 0, r.conta.cenarios[C.cenarioInicial], 1100, M.horasTexto); obs.disconnect(); }
  }, { threshold: 0.6 });
  obs.observe(horas);
}

/* o checklist de janeiro: marcado pelas respostas, e a pessoa vai marcando o resto */
const CK = () => `${CHAVE}-checklist-${estado.sessao}`;
function marcasSalvas() { try { return JSON.parse(localStorage.getItem(CK())) || {}; } catch (_) { return {}; } }
function salvarMarcas(m) { try { localStorage.setItem(CK(), JSON.stringify(m)); } catch (_) { /* aba privada */ } }
function montarChecklist(r) {
  const K = cfg.checklist;
  $('ck-titulo').textContent = K.titulo;
  $('ck-apoio').textContent = K.apoio;
  $('ck-rodape').textContent = K.rodape;
  $('ck-pdf-txt').textContent = K.pdf;
  $('compartilhar-txt').textContent = cfg.resultado.compartilhar.botao;
  const marcas = marcasSalvas();
  const box = $('ck-grupos');
  box.textContent = '';
  let total = 0;
  for (const g of K.grupos) {
    const sec = document.createElement('section');
    sec.className = 'ck-grupo';
    const cab = document.createElement('div');
    cab.className = 'ck-grupo-cabeca';
    const h = document.createElement('h4');
    h.className = 'ck-grupo-titulo';
    h.textContent = g.titulo;
    const q = document.createElement('span');
    q.className = 'ck-grupo-quando';
    q.textContent = g.quando;
    cab.append(h, q);
    const ul = document.createElement('ul');
    ul.className = 'ck-itens';
    for (const it of g.itens) {
      total++;
      const est = r.itens[it.id];
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ck-item';
      b.setAttribute('role', 'checkbox');
      b.dataset.id = it.id;
      b.dataset.estado = est;
      const marcado = it.id in marcas ? marcas[it.id] : est === 'feito';
      b.setAttribute('aria-checked', String(marcado));
      b.innerHTML = `<span class="ck-caixa">${CHECK}</span><span><span class="ck-texto"></span><span class="ck-estado"></span></span>`;
      b.querySelector('.ck-texto').textContent = t(it.texto);
      b.querySelector('.ck-estado').textContent = K.estados[est];
      b.addEventListener('click', () => {
        const novo = b.getAttribute('aria-checked') !== 'true';
        b.setAttribute('aria-checked', String(novo));
        b.classList.remove('bateu');
        void b.offsetWidth;
        if (novo) b.classList.add('bateu');
        vibrar();
        const m = marcasSalvas();
        m[it.id] = novo;
        salvarMarcas(m);
        placar(total);
      });
      li.append(b);
      ul.append(li);
    }
    sec.append(cab, ul);
    box.append(sec);
  }
  placar(total);
}
function placar(total) {
  const feitos = document.querySelectorAll('.ck-item[aria-checked="true"]').length;
  $('ck-contador').textContent = M.aplicar(cfg.checklist.contador, { feitos, total });
  $('ck-barra').style.width = (feitos / total) * 100 + '%';
}

/* fecho: a pergunta da casa e a conversa de 30 minutos */
function montarFecho() {
  const F = cfg.resultado.conversa;
  const p = $('fecho-pergunta');
  p.textContent = '';
  p.append(...comPontuacao(F.pergunta));
  $('assinatura').textContent = cfg.resultado.assinatura;
  $('slogan').textContent = cfg.resultado.slogan;
  $('conversa-txt').textContent = F.botao;
  pintarConversa(false);
}
function pintarConversa(animar) {
  const F = cfg.resultado.conversa;
  const txt = $('fecho-txt');
  const sim = estado.conversa === 'sim';
  txt.classList.toggle('combinado', sim);
  txt.textContent = sim ? F.combinado : t(F.convite);
  $('conversa').hidden = sim;
  if (animar && sim) { txt.classList.remove('entra'); void txt.offsetWidth; }
}
async function pedirConversa() {
  const btn = $('conversa');
  const erro = $('conversa-erro');
  btn.setAttribute('aria-busy', 'true');
  erro.hidden = true;
  try {
    const r = await fetch(RT.servidor, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'conversa', sessao: estado.sessao }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.erro || 'falhou');
    estado.conversa = 'sim';
    salvar();
    evento('quiz_conversa', { de: 'resultado' });
    pintarConversa(true);
  } catch (_) {
    erro.hidden = false;
    erro.textContent = cfg.resultado.conversa.erro;
  } finally {
    btn.removeAttribute('aria-busy');
  }
}

function avisar(texto) {
  const a = $('aviso');
  a.textContent = texto;
  a.classList.add('mostra');
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => a.classList.remove('mostra'), 2200);
}
async function compartilhar() {
  const C = cfg.resultado.compartilhar;
  const url = location.origin + location.pathname + '?utm_source=compartilhado&utm_medium=resultado';
  evento('quiz_compartilhar');
  try {
    if (navigator.share) { await navigator.share({ title: cfg.compartilhamento.titulo, text: C.texto, url }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(`${C.texto} ${url}`); avisar(C.copiado); } catch (_) { avisar(url); }
}

/* ── ligar ── */
montarAbertura();
montarProgresso();
montarCaptura();
ligarNumero();
document.title = cfg.compartilhamento.tituloAba;

$('comecar').addEventListener('click', () => {
  const b = $('comecar');
  if (b.classList.contains('indo')) return;
  if (!estado.iniciou) {
    estado.iniciou = true;
    evento('quiz_iniciado');
  }
  window.AUDACIA_GRAFISMO?.pulso();
  b.classList.add('indo');
  setTimeout(() => {
    b.classList.remove('indo');
    estado.pos = 0;
    salvar();
    abrirPergunta('dir');
  }, calmo() ? 0 : 430);
});
$('capitulo').addEventListener('click', sairCapitulo);
$('voltar').addEventListener('click', () => {
  if (travado) return;
  clearTimeout(capituloTimer);
  if (estado.tela === 'captura') {
    estado.pos = TOTAL - 1;
    abrirPergunta('esq');
  } else if (estado.tela === 'capitulo') {
    estado.pos = Math.max(0, estado.pos - 1);
    abrirPergunta('esq');
  } else if (estado.pos > 0) {
    estado.pos -= 1;
    salvar();
    renderPergunta('esq');
  } else {
    mostrar('abertura');
    animarAbertura();
  }
});
$('ck-pdf').addEventListener('click', () => { evento('quiz_checklist_pdf'); window.print(); });
$('compartilhar').addEventListener('click', compartilhar);
$('conversa').addEventListener('click', pedirConversa);

/* volta pra onde a pessoa estava, se recarregou a aba */
if (estado.tela === 'resultado' && estado.enviado) irResultado(false);
else if (['captura', 'calculo'].includes(estado.tela) && M.sequencia(cfg, estado.respostas).completo) irCaptura();
else if (['pergunta', 'capitulo'].includes(estado.tela) && estado.iniciou) abrirPergunta('dir');
else { mostrar('abertura'); animarAbertura(); }
