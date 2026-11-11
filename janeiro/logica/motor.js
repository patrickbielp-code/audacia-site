/* Audácia · quiz de janeiro · o motor.
 *
 * Só regra, nenhum texto: tudo o que se lê vem do quiz.config.js. O mesmo arquivo roda na página,
 * no servidor (edge function audacia-quiz-janeiro, que recalcula o resultado antes de gravar no CRM)
 * e nos testes (node --test logica/motor.test.mjs).
 *
 * `respostas` é sempre { T1: 'academia', L1: 'sim_tudo', A0: '20', ... } (id da pergunta → id da
 * opção; na pergunta de número, o número em texto ou 'nao_sei').
 */

export const PILARES = ['lembrada', 'atender', 'ficar'];

export function opcaoDe(cfg, idPergunta, idOpcao) {
  const p = cfg.perguntas[idPergunta];
  return p && p.opcoes ? p.opcoes.find((o) => o.id === idOpcao) || null : null;
}

/* ── as palavras que mudam com o tipo de negócio ── */
export function formas(cfg, idTipo) {
  const t = cfg.tipos[idTipo] || cfg.tipos[cfg.tipoPadrao];
  const f = t.genero === 'f';
  const n = t.nome;
  const sua = f ? 'sua' : 'seu';
  return {
    neg: `${sua} ${n}`,
    Neg: `${f ? 'Sua' : 'Seu'} ${n}`,
    no_neg: `${f ? 'na' : 'no'} ${sua} ${n}`,
    do_neg: `${f ? 'da' : 'do'} ${sua} ${n}`,
    pra_neg: `${f ? 'pra' : 'pro'} ${sua} ${n}`,
    esse_neg: `${f ? 'essa' : 'esse'} ${n}`,
    o_meu: `${f ? 'a minha' : 'o meu'} ${n}`,
    pro_meu: `${f ? 'pra minha' : 'pro meu'} ${n}`,
  };
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export function mesDe(data = new Date()) {
  const m = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', month: 'numeric' }).format(data));
  return MESES[m - 1];
}

/* troca {neg}, {mes} etc. Chave desconhecida fica como está (pra aparecer na revisão). */
export function aplicar(texto, vars) {
  return String(texto ?? '').replace(/\{(\w+)\}/g, (x, k) => (vars[k] !== undefined ? String(vars[k]) : x));
}
export function varsDe(cfg, respostas, extra = {}) {
  return { ...formas(cfg, respostas.T1), mes: mesDe(), ...extra };
}

/* ── respostas válidas ── */
export function respostaValida(cfg, id, valor) {
  const p = cfg.perguntas[id];
  if (!p || valor === undefined || valor === null || valor === '') return false;
  if (p.tipo === 'numero') {
    if (valor === 'nao_sei') return true;
    const n = Number(valor);
    return Number.isInteger(n) && n >= p.minimo && n <= p.maximo;
  }
  return !!opcaoDe(cfg, id, valor);
}

/* a sequência é fixa; `completo` diz se todas foram respondidas com valor válido */
export function sequencia(cfg, respostas) {
  const seq = [...cfg.ordem];
  const completo = seq.every((id) => respostaValida(cfg, id, respostas[id]));
  return { seq, completo };
}
export function totalPerguntas(cfg) {
  return cfg.ordem.length;
}
/* a parte (pilar) de cada pergunta; T1 fica fora (null) */
export function pilarDe(cfg, id) {
  return cfg.perguntas[id]?.pilar || null;
}
/* perguntas que valem ponto */
export function pontuaveis(cfg) {
  return cfg.ordem.filter((id) => cfg.perguntas[id].pilar && cfg.perguntas[id].opcoes && !cfg.perguntas[id].tipo);
}

/* ── o resultado ── */
export function calcular(cfg, respostas) {
  const { seq, completo } = sequencia(cfg, respostas);
  if (!completo) throw new Error('quiz incompleto');

  const pilares = {};
  for (const p of PILARES) pilares[p] = { obtido: 0, possivel: 0, pct: 0 };
  const status = {}; // id da pergunta → feito | metade | falta
  const fracos = [];
  let obtido = 0;
  let possivel = 0;
  const ids = pontuaveis(cfg);
  ids.forEach((id, ordem) => {
    const q = cfg.perguntas[id];
    const o = opcaoDe(cfg, id, respostas[id]);
    const max = Math.max(...q.opcoes.map((x) => x.pontos ?? 0));
    pilares[q.pilar].obtido += o.pontos;
    pilares[q.pilar].possivel += max;
    obtido += o.pontos;
    possivel += max;
    status[id] = o.pontos >= max ? 'feito' : o.pontos > 0 ? 'metade' : 'falta';
    if (o.pontos < max && o.achado) fracos.push({ id, pilar: q.pilar, pontos: o.pontos, ordem, achado: o.achado });
  });
  for (const p of PILARES) {
    const x = pilares[p];
    x.pct = x.possivel ? Math.round((x.obtido / x.possivel) * 100) : 0;
  }

  /* o pilar mais fraco (menor %); empate pela ordem de desempateFuro */
  let furo = null;
  for (const p of cfg.desempateFuro) {
    if (furo === null || pilares[p].obtido / pilares[p].possivel < pilares[furo].obtido / pilares[furo].possivel - 1e-9) furo = p;
  }
  const tudoFeito = obtido === possivel;
  const faixa = cfg.faixas.find((f) => obtido <= f.ate) || cfg.faixas[cfg.faixas.length - 1];

  /* as duas respostas que mais pesam: menos pontos primeiro, depois o pilar do furo, depois a ordem */
  const peso = (p) => (p === furo ? 0 : 1 + cfg.desempateFuro.indexOf(p));
  fracos.sort((a, b) => a.pontos - b.pontos || peso(a.pilar) - peso(b.pilar) || a.ordem - b.ordem);
  const achados = fracos.slice(0, 2).map((f) => ({ id: f.id, pilar: f.pilar, pontos: f.pontos, texto: f.achado }));

  /* checklist: item com pergunta herda o estado dela; sem pergunta fica livre */
  const itens = {};
  for (const g of cfg.checklist.grupos) for (const it of g.itens) itens[it.id] = it.pergunta ? status[it.pergunta] : 'livre';

  return {
    seq,
    obtido,
    possivel,
    pct: Math.round((obtido / possivel) * 100),
    pilares,
    furo: tudoFeito ? null : furo,
    faixa: faixa.id,
    achados,
    status,
    itens,
    conta: conta(cfg, respostas),
  };
}

/* ── a conta do WhatsApp ── */
export function conta(cfg, respostas) {
  const v = respostas.A0;
  const quem = respostas.A1 || null;
  if (v === undefined || v === null || v === 'nao_sei') return { sabe: false, quem };
  const n = Number(v);
  const min = cfg.conta.minutosPorConversa;
  const cenarios = {};
  for (const c of cfg.conta.cenarios) cenarios[c.id] = Math.round(n * c.fator * min);
  return { sabe: true, n, minutosHoje: n * min, cenarios, quem };
}

/* 200 → "3h20"; 40 → "40 min"; 120 → "2h" */
export function horasTexto(minutos) {
  const m = Math.round(minutos);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h${String(r).padStart(2, '0')}` : `${h}h`;
}

/* respostas em texto, na ordem respondida (pra ficha do CRM, o e-mail e o resumo) */
export function respostasEmTexto(cfg, respostas) {
  const vars = varsDe(cfg, respostas);
  return cfg.ordem.map((id) => {
    const p = cfg.perguntas[id];
    let resposta;
    if (p.tipo === 'numero') resposta = respostas[id] === 'nao_sei' ? p.naoSei : `${respostas[id]}${Number(respostas[id]) >= p.maximo ? ' ou mais' : ''} ${p.sufixo}`;
    else resposta = opcaoDe(cfg, id, respostas[id])?.texto || '';
    const o = opcaoDe(cfg, id, respostas[id]);
    return {
      id,
      pilar: p.pilar || null,
      pergunta: aplicar(p.titulo, vars),
      resposta,
      pontos: o && typeof o.pontos === 'number' ? o.pontos : null,
    };
  });
}

/* dias até 01/01/2027 no relógio de São Paulo (0 ou menos: janeiro chegou) */
export function diasPraJaneiro(agora = new Date(), alvo = '2027-01-01') {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora);
  return Math.round((Date.parse(alvo + 'T00:00:00Z') - Date.parse(hoje + 'T00:00:00Z')) / 86400000);
}
