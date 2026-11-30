/* Questionário de marca · Audácia (30/11/2026).
 * Link: audacia.marketing/marca/#<token>. O token identifica o questionário no servidor
 * (edge function questionario-marca); perguntas e respostas moram no banco.
 *
 * Salvar sem perder nada (lições de 10/09/2026, "troca de app matava o envio"):
 *  - texto: rascunho no localStorage a cada tecla, envio 1,4 s depois de parar de digitar, no blur e
 *    ao sair da página (keepalive). O rascunho só some quando o servidor confirma aquele mesmo texto.
 *  - áudio e anexo: vão para a fila no IndexedDB ANTES de subir; saem da fila só quando o servidor
 *    confirma. Se a página fechar no meio, a fila sobe quando o link for aberto de novo.
 *  - gravação: sair da página (trocar de app, apagar a tela) para a gravação e SALVA o que já foi
 *    gravado. Nada aqui marca "enviado" sem a resposta do servidor.
 * Todas as chamadas vão em text/plain (sem preflight de CORS); a função lê o JSON do corpo cru.
 */
(function () {
  'use strict';

  var SERVIDOR = 'https://uwsrhlifgdpmkezduimk.supabase.co/functions/v1/questionario-marca';
  var MAX_SEG = 20 * 60;
  var MAX_BYTES = 100 * 1024 * 1024;
  var token = (location.hash || '').replace(/^#/, '').trim();
  var pref = 'qm:' + token.slice(0, 12) + ':';

  var Q = null;
  var atual = -1; // -1 abertura, 0..n-1 pergunta, n revisão, n+1 obrigado
  var estados = {}; // pid -> { texto: {id, texto} | null, arquivos: [] }
  var pendentes = []; // { k, pid, tipo, blob, mime, nome, duracao, estado, progresso, url, tentativas, erro }
  var urls = {}; // resposta_id -> { url, ate }
  var urlsLocais = {}; // resposta_id -> object URL do que foi gravado nesta visita
  var gravacao = null;
  var timersTexto = {};
  var notas = {};

  var $ = function (s, el) { return (el || document).querySelector(s); };
  var palco = $('#palco');
  // aberto pelo painel da plataforma (30/11): mostra o caminho de volta
  try { if (new URLSearchParams(location.search).get('painel') === '1') $('#voltar-painel').hidden = false; } catch (e) { /* sem URLSearchParams */ }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function track(ev, props) {
    try { if (window.audaciaTrack) window.audaciaTrack(ev, Object.assign({ questionario: 'marca' }, props || {})); } catch (e) { /* sem tracker */ }
  }
  var LS = {
    get: function (k) { try { return JSON.parse(localStorage.getItem(pref + k)); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(pref + k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } },
    del: function (k) { try { localStorage.removeItem(pref + k); } catch (e) { /* idem */ } },
  };
  function mmss(s) {
    s = Math.max(0, Math.round(s || 0));
    var m = Math.floor(s / 60), r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }
  function dois(n) { return (n < 10 ? '0' : '') + n; }

  function chamar(acao, dados, keepalive) {
    var corpo = JSON.stringify(Object.assign({ acao: acao, token: token }, dados || {}));
    return fetch(SERVIDOR, {
      method: 'POST', headers: { 'content-type': 'text/plain;charset=UTF-8' }, body: corpo,
      keepalive: !!keepalive && corpo.length < 60000,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.erro || ('erro ' + r.status)); e.status = r.status; throw e; }
        return j;
      });
    });
  }

  /* ---------- fila de arquivos no IndexedDB ---------- */
  var IDB = {
    db: null,
    abrir: function () {
      var self = this;
      if (self.db) return Promise.resolve(self.db);
      return new Promise(function (res, rej) {
        if (!window.indexedDB) return rej(new Error('sem indexedDB'));
        var r = indexedDB.open('questionario-marca', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('pendentes', { keyPath: 'k' }); };
        r.onsuccess = function () { self.db = r.result; res(self.db); };
        r.onerror = function () { rej(r.error); };
      });
    },
    op: function (modo, fn) {
      return this.abrir().then(function (db) {
        return new Promise(function (res, rej) {
          var t = db.transaction('pendentes', modo);
          var out = fn(t.objectStore('pendentes'));
          t.oncomplete = function () { res(out && out.result); };
          t.onerror = function () { rej(t.error); };
          t.onabort = function () { rej(t.error); };
        });
      }).catch(function () { return null; });
    },
    por: function (item) { return this.op('readwrite', function (s) { return s.put(item); }); },
    tirar: function (k) { return this.op('readwrite', function (s) { return s.delete(k); }); },
    todos: function () { return this.op('readonly', function (s) { return s.getAll(); }); },
  };

  /* ---------- estado ---------- */
  function est(pid) {
    if (!estados[pid]) estados[pid] = { texto: null, arquivos: [] };
    return estados[pid];
  }
  function textoAtual(pid) {
    var r = LS.get('r:' + pid);
    if (r && typeof r.t === 'string') return r.t;
    var e = est(pid);
    return e.texto ? e.texto.texto : '';
  }
  function respondida(pid) {
    var e = est(pid);
    if (textoAtual(pid).trim()) return true;
    if (e.arquivos.length) return true;
    return pendentes.some(function (p) { return p.pid === pid; });
  }
  function bloco(id) { return Q.blocos.filter(function (b) { return b.id === id; })[0] || { titulo: '', resumo: '' }; }
  function blocoIndice(id) { for (var i = 0; i < Q.blocos.length; i++) if (Q.blocos[i].id === id) return i; return 0; }

  function progresso() {
    if (!Q) return;
    var n = Q.perguntas.length;
    var feitas = Q.perguntas.filter(function (p) { return respondida(p.id); }).length;
    $('#contador').textContent = feitas + ' de ' + n;
    $('#barra').style.width = (n ? (feitas / n) * 100 : 0) + '%';
    $('#abrir-indice').hidden = false;
    return feitas;
  }

  /* ---------- telas ---------- */
  var nav = document.createElement('nav');
  nav.className = 'navega';
  nav.hidden = true;
  nav.innerHTML = '<div class="navega-linha"><button type="button" class="btn btn-texto" id="ant">Voltar</button>' +
    '<button type="button" class="btn btn-amarelo" id="prox">Próxima</button></div>';
  document.body.appendChild(nav);
  $('#ant').addEventListener('click', function () { ir(atual - 1); });
  $('#prox').addEventListener('click', function () { ir(atual + 1); });

  function ir(i) {
    if (!Q) return;
    var n = Q.perguntas.length;
    i = Math.max(-1, Math.min(n + 1, i));
    if (gravacao) pararGravacao(false, 'A gravação foi salva quando você mudou de pergunta.');
    salvarRascunhos(false);
    atual = i;
    if (i >= 0 && i < n) LS.set('pos', i);
    render();
    window.scrollTo(0, 0);
    var h = $('h1', palco);
    if (h) { h.setAttribute('tabindex', '-1'); try { h.focus({ preventScroll: true }); } catch (e) { h.focus(); } }
  }

  function render() {
    var n = Q.perguntas.length;
    if (atual === -1) renderAbertura();
    else if (atual < n) renderPergunta(atual);
    else if (atual === n) renderRevisao();
    else renderObrigado();
    progresso();
  }

  var ICONE_MIC = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" stroke="currentColor" stroke-width="2"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var ICONE_LAPIS = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 00-4-4L4 16v4z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
  var ICONE_SETA = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function renderAbertura() {
    nav.hidden = true;
    var a = Q.abertura || {};
    var feitas = Q.perguntas.filter(function (p) { return respondida(p.id); }).length;
    var pos = LS.get('pos');
    var primeiraAberta = 0;
    for (var i = 0; i < Q.perguntas.length; i++) { if (!respondida(Q.perguntas[i].id)) { primeiraAberta = i; break; } }
    var retomar = typeof pos === 'number' && pos >= 0 && pos < Q.perguntas.length ? pos : primeiraAberta;
    var paras = (a.paragrafos || []).map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('');
    var concluido = Q.status === 'concluido';
    palco.innerHTML =
      '<section class="tela abertura">' +
      '<p class="selo">' + esc(Q.marca_nome || Q.titulo) + '</p>' +
      '<h1>' + esc(a.titulo || Q.titulo) + '</h1>' + paras +
      (a.assinatura ? '<p class="assinatura">' + esc(a.assinatura) + '</p>' : '') +
      '<div class="modos"><div class="modo">' + ICONE_MIC + '<span>Grava um áudio</span></div>' +
      '<div class="modo">' + ICONE_LAPIS + '<span>Ou escreve</span></div></div>' +
      (feitas ? '<p class="retomada">' + (concluido ? 'Você já concluiu e pode completar o que quiser. ' : '') +
        'Você respondeu ' + feitas + ' de ' + Q.perguntas.length + '. Está tudo salvo.</p>' : '') +
      '<div class="acoes">' +
      (feitas
        ? '<button type="button" class="btn btn-amarelo" id="comecar">Continuar na pergunta ' + (retomar + 1) + ICONE_SETA + '</button>' +
          '<button type="button" class="btn btn-borda" id="do-inicio">Ver do começo</button>'
        : '<button type="button" class="btn btn-amarelo" id="comecar">Começar' + ICONE_SETA + '</button>') +
      '</div></section>';
    $('#comecar').addEventListener('click', function () { ir(feitas ? retomar : 0); });
    var di = $('#do-inicio');
    if (di) di.addEventListener('click', function () { ir(0); });
  }

  function renderPergunta(i) {
    var p = Q.perguntas[i];
    var b = bloco(p.bloco);
    var bi = blocoIndice(p.bloco);
    var primeiraDoBloco = i === 0 || Q.perguntas[i - 1].bloco !== p.bloco;
    palco.innerHTML =
      '<section class="tela pergunta" data-pid="' + esc(p.id) + '">' +
      '<div class="cabeca-bloco"><p class="selo">Bloco ' + (bi + 1) + ' de ' + Q.blocos.length + ' · ' + esc(b.titulo) + '</p>' +
      (primeiraDoBloco && b.resumo ? '<p>' + esc(b.resumo) + '</p>' : '') + '</div>' +
      '<p class="numero"><b>' + dois(i + 1) + '</b> de ' + Q.perguntas.length + '</p>' +
      '<h1>' + esc(p.titulo) + '</h1>' +
      (p.ajuda ? '<p class="ajuda">' + esc(p.ajuda) + '</p>' : '') +
      '<div class="resposta">' +
      '<div id="zona-gravar"></div>' +
      '<div class="linha-sec"><label class="btn btn-texto" for="arq-audio">Ou envia um áudio já gravado</label>' +
      '<input type="file" id="arq-audio" class="arquivo-oculto" accept="audio/*"></div>' +
      '<div class="nota" id="nota" hidden></div>' +
      '<div class="arquivos" id="lista-audio"></div>' +
      '<div class="escrever"><label for="txt">Ou escreve aqui</label>' +
      '<textarea id="txt" placeholder="Escreve do seu jeito. Salva sozinho."></textarea>' +
      '<div class="salvo" id="salvo" aria-live="polite"></div></div>' +
      (p.anexo
        ? '<div class="anexar"><label class="btn btn-borda" for="arq-anexo">Anexar fotos, prints ou PDF</label>' +
          '<input type="file" id="arq-anexo" class="arquivo-oculto" multiple accept="image/*,application/pdf">' +
          '<div class="arquivos" id="lista-anexo"></div></div>'
        : '') +
      '</div></section>';

    var txt = $('#txt');
    txt.value = textoAtual(p.id);
    ajustarAltura(txt);
    txt.addEventListener('input', function () { ajustarAltura(txt); aoDigitar(p.id, txt.value); });
    txt.addEventListener('blur', function () { salvarTexto(p.id); });
    $('#arq-audio').addEventListener('change', function (e) { escolherArquivos(p.id, 'audio', e.target); });
    var an = $('#arq-anexo');
    if (an) an.addEventListener('change', function (e) { escolherArquivos(p.id, 'anexo', e.target); });

    var r = LS.get('r:' + p.id);
    if (r) marcarSalvo(p.id, 'pendente');
    else if (est(p.id).texto) marcarSalvo(p.id, 'ok');
    renderGravar();
    renderArquivos(p.id);
    if (notas[p.id]) mostrarNota(p.id, notas[p.id].t, notas[p.id].erro);

    nav.hidden = false;
    $('#ant').textContent = i === 0 ? 'Início' : 'Voltar';
    $('#prox').innerHTML = (i === Q.perguntas.length - 1 ? 'Revisar e concluir' : (respondida(p.id) ? 'Próxima' : 'Pular por agora')) + ICONE_SETA;
  }

  function atualizarBotaoProx() {
    if (!Q || atual < 0 || atual >= Q.perguntas.length) return;
    var p = Q.perguntas[atual];
    $('#prox').innerHTML = (atual === Q.perguntas.length - 1 ? 'Revisar e concluir' : (respondida(p.id) ? 'Próxima' : 'Pular por agora')) + ICONE_SETA;
  }

  function ajustarAltura(t) {
    t.style.height = 'auto';
    t.style.height = Math.min(Math.max(t.scrollHeight + 2, 150), 520) + 'px';
  }

  function renderRevisao() {
    var a = Q.abertura || {};
    var faltam = Q.perguntas.map(function (p, i) { return { p: p, i: i }; }).filter(function (x) { return !respondida(x.p.id); });
    var feitas = Q.perguntas.length - faltam.length;
    var audios = 0, anexos = 0;
    Object.keys(estados).forEach(function (k) {
      estados[k].arquivos.forEach(function (r) { if (r.tipo === 'audio') audios++; else anexos++; });
    });
    var enviando = pendentes.length;
    palco.innerHTML =
      '<section class="tela fim">' +
      '<p class="selo">Revisão</p>' +
      '<h1>' + esc(a.fim_titulo || 'Terminou? Confere e conclui.') + '</h1>' +
      '<div class="resumo"><span class="chip"><b>' + feitas + '</b> de ' + Q.perguntas.length + ' respondidas</span>' +
      '<span class="chip"><b>' + audios + '</b> áudio' + (audios === 1 ? '' : 's') + '</span>' +
      (anexos ? '<span class="chip"><b>' + anexos + '</b> anexo' + (anexos === 1 ? '' : 's') + '</span>' : '') + '</div>' +
      '<p>' + esc(a.fim_texto || '') + '</p>' +
      (enviando ? '<p class="nota">Ainda tem ' + enviando + ' arquivo' + (enviando === 1 ? '' : 's') + ' subindo. Espera terminar pra concluir.</p>' : '') +
      (faltam.length
        ? '<p class="nota">Faltam ' + faltam.length + ' pergunta' + (faltam.length === 1 ? '' : 's') + '. Pode voltar nelas ou concluir assim mesmo.</p>' +
          '<details class="faltam"' + (faltam.length <= 8 ? ' open' : '') + '><summary>Ver quais faltam</summary><div class="indice-lista">' + faltam.map(function (x) {
            return '<button type="button" class="indice-item" data-ir="' + x.i + '"><span class="n">' + dois(x.i + 1) + '</span><span>' + esc(x.p.titulo) + '</span><span class="marca-r"></span></button>';
          }).join('') + '</div></details>'
        : '') +
      '<div class="acoes"><button type="button" class="btn btn-amarelo" id="concluir"' + (enviando ? ' disabled' : '') + '>Concluir' + ICONE_SETA + '</button>' +
      '<button type="button" class="btn btn-borda" id="voltar-perguntas">Voltar às perguntas</button></div>' +
      '<div class="nota erro" id="erro-concluir" hidden></div>' +
      '</section>';
    nav.hidden = true;
    palco.querySelectorAll('[data-ir]').forEach(function (b) { b.addEventListener('click', function () { ir(Number(b.getAttribute('data-ir'))); }); });
    $('#voltar-perguntas').addEventListener('click', function () { ir(Q.perguntas.length - 1); });
    $('#concluir').addEventListener('click', concluir);
  }

  function concluir() {
    var btn = $('#concluir');
    btn.disabled = true;
    btn.textContent = 'Enviando...';
    salvarRascunhos(false);
    var esperar = Object.keys(timersTexto).length ? 1500 : 0;
    setTimeout(function () {
      chamar('concluir', {}).then(function () {
        Q.status = 'concluido';
        track('questionario_concluido', { respondidas: progresso() });
        ir(Q.perguntas.length + 1);
      }).catch(function (e) {
        btn.disabled = false;
        btn.innerHTML = 'Concluir' + ICONE_SETA;
        var el = $('#erro-concluir');
        el.hidden = false;
        el.textContent = 'Não consegui concluir agora (' + e.message + '). Confere a internet e tenta de novo. As respostas já estão salvas.';
      });
    }, esperar);
  }

  function renderObrigado() {
    var a = Q.abertura || {};
    nav.hidden = true;
    palco.innerHTML =
      '<section class="tela fim"><p class="selo">Concluído</p>' +
      '<h1>' + esc(a.obrigado_titulo || 'Recebemos tudo.') + '</h1>' +
      '<p>' + esc(a.obrigado_texto || '') + '</p>' +
      '<div class="acoes"><button type="button" class="btn btn-borda" id="rever">Ver as perguntas de novo</button></div></section>';
    $('#rever').addEventListener('click', function () { ir(0); });
  }

  /* ---------- índice ---------- */
  function abrirIndice() {
    var html = '';
    var ultimo = null;
    Q.perguntas.forEach(function (p, i) {
      if (p.bloco !== ultimo) { html += '<p class="indice-bloco">' + esc(bloco(p.bloco).titulo) + '</p>'; ultimo = p.bloco; }
      html += '<button type="button" class="indice-item' + (i === atual ? ' atual' : '') + '" data-ir="' + i + '">' +
        '<span class="n">' + dois(i + 1) + '</span><span>' + esc(p.titulo) + '</span>' +
        '<span class="marca-r' + (respondida(p.id) ? ' sim' : '') + '" aria-label="' + (respondida(p.id) ? 'respondida' : 'sem resposta') + '"></span></button>';
    });
    html += '<p class="indice-bloco">Fim</p><button type="button" class="indice-item" data-ir="' + Q.perguntas.length + '"><span class="n"></span><span>Revisar e concluir</span><span></span></button>';
    $('#indice-lista').innerHTML = html;
    $('#indice').hidden = false;
    $('#indice-lista').querySelectorAll('[data-ir]').forEach(function (b) {
      b.addEventListener('click', function () { fecharIndice(); ir(Number(b.getAttribute('data-ir'))); });
    });
    var at = $('.indice-item.atual', $('#indice-lista'));
    if (at) at.scrollIntoView({ block: 'center' });
    $('#fechar-indice').focus();
  }
  function fecharIndice() { $('#indice').hidden = true; }
  $('#abrir-indice').addEventListener('click', abrirIndice);
  $('#fechar-indice').addEventListener('click', fecharIndice);
  $('#indice').addEventListener('click', function (e) { if (e.target === $('#indice')) fecharIndice(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fecharIndice(); });

  /* ---------- texto ---------- */
  function noPalco(pid) {
    var s = $('.pergunta', palco);
    return s && s.getAttribute('data-pid') === pid;
  }
  function marcarSalvo(pid, estado) {
    if (!noPalco(pid)) return;
    var el = $('#salvo');
    el.className = 'salvo' + (estado === 'ok' ? ' ok' : estado === 'erro' ? ' erro' : '');
    el.textContent = {
      digitando: '', pendente: 'Salvando...', salvando: 'Salvando...', ok: 'Salvo',
      erro: 'Sem conexão agora. Seu texto está guardado neste aparelho e vai salvar sozinho.',
    }[estado] || '';
  }
  function aoDigitar(pid, valor) {
    LS.set('r:' + pid, { t: valor, at: Date.now() });
    marcarSalvo(pid, 'digitando');
    clearTimeout(timersTexto[pid]);
    timersTexto[pid] = setTimeout(function () { salvarTexto(pid); }, 1400);
    atualizarBotaoProx();
    progresso();
  }
  function salvarTexto(pid, keepalive) {
    clearTimeout(timersTexto[pid]);
    delete timersTexto[pid];
    var r = LS.get('r:' + pid);
    if (!r) return Promise.resolve();
    var valor = r.t;
    var e = est(pid);
    var servidor = e.texto ? e.texto.texto : '';
    if (servidor === valor || (!servidor && !valor.trim())) { LS.del('r:' + pid); marcarSalvo(pid, valor.trim() ? 'ok' : ''); return Promise.resolve(); }
    marcarSalvo(pid, 'salvando');
    var primeira = !servidor;
    return chamar('texto', { pergunta_id: pid, texto: valor }, keepalive).then(function (j) {
      e.texto = valor.trim() ? { id: j.id, texto: valor } : null;
      var ag = LS.get('r:' + pid);
      if (ag && ag.t === valor) LS.del('r:' + pid);
      marcarSalvo(pid, valor.trim() ? 'ok' : '');
      if (primeira && valor.trim()) track('questionario_resposta', { pergunta: pid, tipo: 'texto' });
      progresso();
    }).catch(function (err) {
      if (err && (err.status === 404 || err.status === 410)) return;
      marcarSalvo(pid, 'erro');
      clearTimeout(timersTexto['retry:' + pid]);
      timersTexto['retry:' + pid] = setTimeout(function () { delete timersTexto['retry:' + pid]; salvarTexto(pid); }, 7000);
    });
  }
  function salvarRascunhos(keepalive) {
    if (!Q) return;
    Q.perguntas.forEach(function (p) { if (LS.get('r:' + p.id)) salvarTexto(p.id, keepalive); });
  }

  /* ---------- gravação ---------- */
  function mimeGravacao() {
    if (!window.MediaRecorder) return null;
    var c = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/aac'];
    for (var i = 0; i < c.length; i++) { try { if (MediaRecorder.isTypeSupported(c[i])) return c[i]; } catch (e) { /* segue */ } }
    return '';
  }

  function renderGravar() {
    var z = $('#zona-gravar');
    if (!z) return;
    var pid = $('.pergunta', palco).getAttribute('data-pid');
    if (gravacao && gravacao.pid === pid) {
      var pedindo = gravacao.estado === 'pedindo';
      z.innerHTML = '<div class="gravando">' +
        '<div class="estado"><span class="pulso"></span>' + (pedindo ? 'Liberando o microfone...' : 'Gravando') + '</div>' +
        '<div class="tempo" id="tempo">0:00</div>' +
        '<div class="ondas" id="ondas">' + new Array(24).join('<i></i>') + '</div>' +
        '<div class="acoes"><button type="button" class="btn btn-amarelo" id="parar"' + (pedindo ? ' disabled' : '') + '>Parar e salvar</button>' +
        '<button type="button" class="btn btn-texto" id="descartar">Descartar</button></div></div>';
      $('#parar').addEventListener('click', function () { pararGravacao(false); });
      $('#descartar').addEventListener('click', function () { pararGravacao(true); });
    } else {
      var temAudio = est(pid).arquivos.some(function (r) { return r.tipo === 'audio'; }) || pendentes.some(function (p) { return p.pid === pid && p.tipo === 'audio'; });
      z.innerHTML = '<button type="button" class="btn btn-amarelo gravar" id="gravar"><span class="bolinha">' + ICONE_MIC + '</span>' +
        (temAudio ? 'Gravar mais um áudio' : 'Gravar áudio') + '</button>';
      $('#gravar').addEventListener('click', function () { iniciarGravacao(pid); });
    }
  }

  function iniciarGravacao(pid) {
    if (gravacao) return;
    esconderNota(pid);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      mostrarNota(pid, 'Este navegador não deixa gravar aqui. Abre o link no Safari ou no Chrome, ou manda um áudio que já está no celular, ou escreve.', true);
      return;
    }
    // getUserMedia chamado direto no toque (Safari do iPhone só libera dentro do gesto)
    var pedido = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    var g = { pid: pid, estado: 'pedindo' };
    gravacao = g;
    renderGravar();
    pedido.then(function (stream) {
      if (gravacao !== g) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      var mime = mimeGravacao();
      var rec;
      try { rec = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 64000 }) : new MediaRecorder(stream); } catch (e) { rec = new MediaRecorder(stream); }
      g.stream = stream; g.rec = rec; g.chunks = []; g.inicio = Date.now(); g.estado = 'gravando';
      g.mime = (rec.mimeType || mime || 'audio/webm');
      rec.ondataavailable = function (e) { if (e.data && e.data.size) g.chunks.push(e.data); };
      rec.onstop = function () { finalizarGravacao(g); };
      rec.start(1000);
      try {
        var C = window.AudioContext || window.webkitAudioContext;
        g.ctx = new C();
        var src = g.ctx.createMediaStreamSource(stream);
        g.an = g.ctx.createAnalyser();
        g.an.fftSize = 512;
        src.connect(g.an);
        g.buf = new Uint8Array(g.an.fftSize);
      } catch (e) { g.an = null; }
      g.timer = setInterval(function () { tick(g); }, 120);
      renderGravar();
      track('questionario_gravando', { pergunta: pid });
    }).catch(function () {
      if (gravacao === g) gravacao = null;
      renderGravar();
      mostrarNota(pid, 'Não deu pra usar o microfone. Libera o microfone pra este site nas configurações do navegador e tenta de novo. Se preferir, escreve ou manda um áudio que já está no celular.', true);
    });
  }

  function tick(g) {
    var seg = (Date.now() - g.inicio) / 1000;
    var t = $('#tempo');
    if (t && noPalco(g.pid)) t.textContent = mmss(seg);
    if (g.an && noPalco(g.pid)) {
      g.an.getByteTimeDomainData(g.buf);
      var soma = 0;
      for (var i = 0; i < g.buf.length; i++) { var v = (g.buf[i] - 128) / 128; soma += v * v; }
      var nivel = Math.min(1, Math.sqrt(soma / g.buf.length) * 4);
      var barras = document.querySelectorAll('#ondas i');
      for (var j = 0; j < barras.length - 1; j++) barras[j].style.height = barras[j + 1].style.height || '6px';
      if (barras.length) barras[barras.length - 1].style.height = Math.max(6, Math.round(nivel * 28)) + 'px';
    }
    if (seg >= MAX_SEG) pararGravacao(false, 'O áudio chegou a 20 minutos e foi salvo. Se quiser continuar, grava mais um.');
  }

  function pararGravacao(descartar, motivo) {
    var g = gravacao;
    if (!g) return;
    g.descartar = !!descartar;
    g.motivo = motivo || null;
    if (g.rec && g.rec.state !== 'inactive') {
      try { g.rec.stop(); } catch (e) { finalizarGravacao(g); }
    } else {
      limparGravacao(g);
    }
  }
  function limparGravacao(g) {
    clearInterval(g.timer);
    try { if (g.stream) g.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* já parado */ }
    try { if (g.ctx) g.ctx.close(); } catch (e) { /* idem */ }
    if (gravacao === g) gravacao = null;
    if (noPalco(g.pid)) renderGravar();
  }
  function finalizarGravacao(g) {
    if (g.finalizada) return;
    g.finalizada = true;
    var dur = (Date.now() - g.inicio) / 1000;
    limparGravacao(g);
    if (g.descartar) return;
    var tipoBase = String(g.mime).split(';')[0];
    var blob = new Blob(g.chunks || [], { type: tipoBase });
    if (!blob.size || dur < 0.7) { mostrarNota(g.pid, 'O áudio ficou vazio. Tenta de novo.', true); return; }
    novoPendente({ pid: g.pid, tipo: 'audio', blob: blob, mime: tipoBase, nome: null, duracao: dur });
    if (g.motivo) mostrarNota(g.pid, g.motivo, false);
  }

  /* ---------- arquivos escolhidos ---------- */
  function escolherArquivos(pid, tipo, input) {
    var arqs = Array.prototype.slice.call(input.files || []);
    input.value = '';
    arqs.forEach(function (f) {
      var mime = (f.type || '').toLowerCase();
      if (!mime && /\.m4a$/i.test(f.name)) mime = 'audio/mp4';
      if (!mime && /\.(heic|heif)$/i.test(f.name)) mime = 'image/heic';
      if (tipo === 'audio' && mime.indexOf('audio/') !== 0) { mostrarNota(pid, '"' + f.name + '" não parece um áudio.', true); return; }
      if (f.size > MAX_BYTES) { mostrarNota(pid, '"' + f.name + '" passa de 100 MB. Manda um menor ou divide em partes.', true); return; }
      if (!f.size) return;
      var p = { pid: pid, tipo: tipo, blob: f, mime: mime, nome: f.name, duracao: null };
      if (tipo === 'audio') {
        try {
          var a = new Audio();
          a.preload = 'metadata';
          a.onloadedmetadata = function () { if (isFinite(a.duration)) p.duracao = a.duration; URL.revokeObjectURL(a.src); };
          a.src = URL.createObjectURL(f);
        } catch (e) { /* sem duração */ }
      }
      novoPendente(p);
    });
  }

  function novoPendente(p) {
    p.k = token.slice(0, 12) + ':' + Date.now() + ':' + Math.random().toString(36).slice(2, 8);
    p.token = token;
    p.criado = Date.now();
    p.estado = 'na fila';
    p.progresso = 0;
    p.tentativas = 0;
    p.url = URL.createObjectURL(p.blob);
    pendentes.push(p);
    IDB.por({ k: p.k, token: token, pid: p.pid, tipo: p.tipo, blob: p.blob, mime: p.mime, nome: p.nome, duracao: p.duracao, criado: p.criado });
    if (noPalco(p.pid)) { renderArquivos(p.pid); renderGravar(); atualizarBotaoProx(); }
    progresso();
    enviar(p);
  }

  function putArquivo(url, blob, mime, aoProgresso) {
    return new Promise(function (res, rej) {
      var x = new XMLHttpRequest();
      x.open('PUT', url);
      x.setRequestHeader('content-type', mime);
      x.upload.onprogress = function (e) { if (e.lengthComputable) aoProgresso(e.loaded / e.total); };
      x.onload = function () { if (x.status >= 200 && x.status < 300) res(); else rej(new Error('envio recusado (' + x.status + ')')); };
      x.onerror = function () { rej(new Error('sem conexão')); };
      x.send(blob);
    });
  }

  function enviar(p) {
    if (p.estado === 'enviando') return;
    p.estado = 'enviando';
    p.progresso = 0;
    p.erro = null;
    pintarPendente(p);
    var caminho;
    chamar('subir', { pergunta_id: p.pid, tipo: p.tipo, mime: p.mime, bytes: p.blob.size })
      .then(function (s) {
        caminho = s;
        return putArquivo(s.url, p.blob, s.mime, function (f) { p.progresso = f; pintarPendente(p); });
      })
      .then(function () {
        return chamar('confirmar', { pergunta_id: p.pid, tipo: p.tipo, path: caminho.path, mime: caminho.mime, duracao_s: p.duracao, nome: p.nome });
      })
      .then(function (c) {
        pendentes = pendentes.filter(function (x) { return x !== p; });
        IDB.tirar(p.k);
        var e = est(p.pid);
        if (!e.arquivos.some(function (r) { return r.id === c.resposta.id; })) e.arquivos.push(c.resposta);
        urlsLocais[c.resposta.id] = p.url;
        track('questionario_resposta', { pergunta: p.pid, tipo: p.tipo });
        if (noPalco(p.pid)) { renderArquivos(p.pid); atualizarBotaoProx(); }
        if (atual === Q.perguntas.length) renderRevisao();
        progresso();
      })
      .catch(function (err) {
        p.estado = 'erro';
        p.tentativas++;
        var definitivo = err && err.status && err.status >= 400 && err.status < 500 && err.status !== 409 && err.status !== 429;
        p.erro = definitivo ? err.message : 'Sem conexão. Vou tentar de novo sozinho.';
        pintarPendente(p);
        if (!definitivo) setTimeout(function () { if (p.estado === 'erro') enviar(p); }, Math.min(30000, 4000 * p.tentativas));
      });
  }

  /* ---------- lista de áudios e anexos ---------- */
  function rotuloAudio(n, dur) { return 'Áudio ' + n + (dur ? ' · ' + mmss(dur) : ''); }

  function renderArquivos(pid) {
    if (!noPalco(pid)) return;
    var e = est(pid);
    ['audio', 'anexo'].forEach(function (tipo) {
      var lista = $('#lista-' + tipo);
      if (!lista) return;
      var salvos = e.arquivos.filter(function (r) { return r.tipo === tipo; });
      var fila = pendentes.filter(function (p) { return p.pid === pid && p.tipo === tipo; });
      var html = '';
      salvos.forEach(function (r, i) {
        var nome = tipo === 'audio' ? rotuloAudio(i + 1, r.duracao_s) : (r.arquivo_nome || 'Anexo ' + (i + 1));
        var midia = '';
        if (tipo === 'audio') midia = '<audio controls preload="none" data-rid="' + r.id + '"></audio>';
        else if (/^image\//.test(r.mime || '') && !/hei[cf]/.test(r.mime || '')) midia = '<img alt="" data-rid="' + r.id + '">';
        html += '<div class="item" data-salvo="' + r.id + '"><div class="item-rotulo"><span>' + esc(nome) + '</span>' +
          '<span class="item-estado ok">Salvo</span></div>' +
          '<button type="button" class="apagar" data-apagar="' + r.id + '">Apagar</button>' + midia + '</div>';
      });
      fila.forEach(function (p) {
        var nome = tipo === 'audio' ? (p.nome || rotuloAudio(salvos.length + 1, p.duracao)) : (p.nome || 'Anexo');
        html += '<div class="item" data-pend="' + p.k + '"><div class="item-rotulo"><span>' + esc(nome) + '</span>' +
          '<span class="item-estado" data-estado></span></div><span></span>' +
          '<progress max="1" value="0"></progress></div>';
      });
      lista.innerHTML = html;
      fila.forEach(pintarPendente);
      lista.querySelectorAll('[data-apagar]').forEach(function (b) {
        b.addEventListener('click', function () { apagar(pid, b.getAttribute('data-apagar'), b); });
      });
      lista.querySelectorAll('[data-rid]').forEach(function (m) { carregarMidia(m, m.getAttribute('data-rid')); });
    });
  }

  function pintarPendente(p) {
    var el = document.querySelector('[data-pend="' + p.k + '"]');
    if (!el) return;
    var st = $('[data-estado]', el);
    var pr = $('progress', el);
    if (p.estado === 'enviando') {
      st.className = 'item-estado';
      st.textContent = 'Enviando ' + Math.round(p.progresso * 100) + '%';
      pr.hidden = false; pr.value = p.progresso;
    } else if (p.estado === 'erro') {
      st.className = 'item-estado erro';
      st.textContent = p.erro || 'Não enviou';
      pr.hidden = true;
      var slot = el.children[1];
      if (slot && !slot.querySelector('button')) {
        slot.innerHTML = '<button type="button" class="apagar">Tentar agora</button>';
        slot.querySelector('button').addEventListener('click', function () { enviar(p); });
      }
    } else {
      st.className = 'item-estado';
      st.textContent = 'Na fila';
      pr.hidden = true;
    }
  }

  function carregarMidia(el, rid) {
    if (urlsLocais[rid]) { el.src = urlsLocais[rid]; return; }
    var u = urls[rid];
    if (u && u.ate > Date.now()) { el.src = u.url; return; }
    chamar('ouvir', { resposta_id: rid }).then(function (j) {
      urls[rid] = { url: j.url, ate: Date.now() + 50 * 60 * 1000 };
      el.src = j.url;
    }).catch(function () { /* fica sem prévia; o arquivo está salvo */ });
  }

  function apagar(pid, rid, botao) {
    if (botao.getAttribute('data-confirma') !== '1') {
      botao.setAttribute('data-confirma', '1');
      botao.textContent = 'Toca de novo pra apagar';
      setTimeout(function () { if (botao.isConnected) { botao.removeAttribute('data-confirma'); botao.textContent = 'Apagar'; } }, 4000);
      return;
    }
    botao.disabled = true;
    botao.textContent = 'Apagando...';
    chamar('apagar', { resposta_id: rid }).then(function () {
      var e = est(pid);
      e.arquivos = e.arquivos.filter(function (r) { return r.id !== rid; });
      renderArquivos(pid);
      renderGravar();
      atualizarBotaoProx();
      progresso();
    }).catch(function () {
      botao.disabled = false;
      botao.textContent = 'Não apagou, tenta de novo';
    });
  }

  function mostrarNota(pid, texto, erro) {
    notas[pid] = { t: texto, erro: !!erro };
    if (!noPalco(pid)) return;
    var n = $('#nota');
    n.hidden = false;
    n.className = 'nota' + (erro ? ' erro' : '');
    n.textContent = texto;
  }
  function esconderNota(pid) {
    delete notas[pid];
    if (noPalco(pid)) $('#nota').hidden = true;
  }

  /* ---------- sair da página ---------- */
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      if (gravacao && gravacao.estado === 'gravando') pararGravacao(false, 'A gravação parou quando você saiu da página. O que você gravou até ali foi salvo.');
      salvarRascunhos(true);
    }
  });
  window.addEventListener('pagehide', function () { salvarRascunhos(true); });
  window.addEventListener('online', function () {
    pendentes.forEach(function (p) { if (p.estado === 'erro') enviar(p); });
    salvarRascunhos(false);
  });
  window.addEventListener('beforeunload', function (e) {
    if (gravacao || pendentes.some(function (p) { return p.estado === 'enviando'; })) { e.preventDefault(); e.returnValue = ''; }
  });
  window.addEventListener('hashchange', function () { location.reload(); });

  /* ---------- começo ---------- */
  function falhaAbrir(msg, tentar) {
    palco.innerHTML = '<section class="tela"><p class="aviso">' + esc(msg) + '</p>' +
      (tentar ? '<div class="acoes" style="justify-content:center"><button type="button" class="btn btn-borda" id="de-novo">Tentar de novo</button></div>' : '') + '</section>';
    if (tentar) $('#de-novo').addEventListener('click', function () { location.reload(); });
  }

  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) {
    falhaAbrir('Este link está incompleto. Confere se copiou o link inteiro, ou pede o link de novo pra quem te mandou.');
    return;
  }

  chamar('abrir').then(function (j) {
    Q = j;
    (j.respostas || []).forEach(function (r) {
      var e = est(r.pergunta_id);
      if (r.tipo === 'texto') e.texto = { id: r.id, texto: r.texto || '' };
      else e.arquivos.push(r);
    });
    return IDB.todos().then(function (itens) {
      (itens || []).filter(function (it) { return it.token === token; }).forEach(function (it) {
        var p = { k: it.k, token: it.token, pid: it.pid, tipo: it.tipo, blob: it.blob, mime: it.mime, nome: it.nome, duracao: it.duracao, criado: it.criado, estado: 'na fila', progresso: 0, tentativas: 0 };
        try { p.url = URL.createObjectURL(it.blob); } catch (e) { p.url = null; }
        pendentes.push(p);
      });
    });
  }).then(function () {
    track('questionario_aberto', { status: Q.status });
    atual = -1;
    render();
    salvarRascunhos(false);
    pendentes.forEach(enviar);
  }).catch(function (e) {
    if (e && e.status === 404) falhaAbrir('Este link não abriu. Confere se copiou o link inteiro, ou pede o link de novo pra quem te mandou.');
    else if (e && e.status === 410) falhaAbrir('Este questionário já foi fechado. Obrigado!');
    else falhaAbrir('Não consegui carregar as perguntas. Confere a internet e tenta de novo.', true);
  });
})();
