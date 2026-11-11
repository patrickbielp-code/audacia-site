/* Audácia · quiz de janeiro · o grafismo de canto com vida própria.
 *
 * Os mesmos pontos do canto-dither.svg (aprovado no quiz em 13/10), lidos do próprio arquivo, então
 * a forma parada é idêntica à estática. A vida é a lei da casa (skill motion-de-pagina): DESCANSO faz
 * parte. Uma onda atravessa o canto a cada ~8 s em 1,4 s (82% do tempo parado), acende alguns pontos
 * de amarelo e volta. No computador, os pontos crescem um pouco perto do cursor. No toque em "Fazer
 * o teste", a onda passa na hora (window.AUDACIA_GRAFISMO.pulso).
 *
 * Sem JavaScript, com movimento reduzido ou se o SVG não carregar: fica a máscara parada do CSS.
 * Só desenha quando a abertura está na tela; fora dela, nenhum quadro.
 */
(function () {
  'use strict';
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var teste = document.createElement('canvas');
  if (!teste.getContext || !teste.getContext('2d')) return;

  var BASE = '#2a2e34'; // o mesmo tom da máscara parada
  var CLARO = '#4b515b';
  var AMARELO = '#ffc200';
  var LADO_SVG = 480;
  var CELULA = 5;
  var CICLO = 8200; // ms entre uma onda e outra
  var TRAVESSIA = 1400; // ms da onda atravessando
  var cantos = [];
  var pontos = null;
  var cursor = null;
  var ondaExtra = null; // a onda pedida pelo toque
  var t0 = performance.now();
  var rodando = false;

  function ler(svg) {
    var lista = [];
    var re = /M(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)h/g;
    var m;
    while ((m = re.exec(svg))) {
      var x = parseFloat(m[1]), y = parseFloat(m[2]);
      var d = Math.sqrt(x * x + y * y) / (LADO_SVG * 1.15); // 0 no canto, ~1 na borda da tinta
      /* sorteio estável por ponto: quem acende de amarelo e o atraso de cada um */
      var s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      lista.push({ x: x, y: y, d: d, r: s - Math.floor(s) });
    }
    return lista;
  }

  function medir(c) {
    var r = c.el.getBoundingClientRect();
    if (!r.width) return false;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.lado = r.width;
    c.cv.width = Math.round(r.width * dpr);
    c.cv.height = Math.round(r.height * dpr);
    c.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.k = r.width / LADO_SVG;
    c.girado = c.el.classList.contains('ab-canto--pe');
    return true;
  }

  /* força da onda num ponto: um sino estreito que anda do canto pra fora */
  function onda(frente, d, largura) {
    var q = 1 - Math.pow((d - frente) / largura, 2);
    return q > 0 ? q * q : 0;
  }

  function desenhar(c, agora) {
    if (!c.k && !medir(c)) return;
    var ctx = c.ctx;
    ctx.clearRect(0, 0, c.lado, c.lado);
    var k = c.k;
    /* a onda do ciclo (com descanso) e a do toque, se houver */
    var dentro = (agora - t0) % CICLO;
    var frente = dentro < TRAVESSIA ? (dentro / TRAVESSIA) * 1.35 - 0.15 : null;
    var extra = null;
    if (ondaExtra !== null) {
      var e = (agora - ondaExtra) / 1100;
      if (e < 1) extra = e * 1.4 - 0.2; else ondaExtra = null;
    }
    var cx = null, cy = null;
    if (cursor && c.rect) {
      cx = (cursor.x - c.rect.left) / k;
      cy = (cursor.y - c.rect.top) / k;
      if (c.girado) { cx = LADO_SVG - cx; cy = LADO_SVG - cy; }
    }
    var amarelos = [];
    var claros = [];
    ctx.fillStyle = BASE;
    for (var i = 0; i < pontos.length; i++) {
      var p = pontos[i];
      var forca = 0;
      if (frente !== null) forca = onda(frente, p.d, 0.16);
      if (extra !== null) forca = Math.max(forca, onda(extra, p.d, 0.22) * 1.2);
      var perto = 0;
      if (cx !== null) {
        var dx = p.x - cx, dy = p.y - cy;
        var g = 1 - (dx * dx + dy * dy) / (90 * 90);
        if (g > 0) perto = g * g;
      }
      var cresce = 1 + 0.55 * forca + 0.45 * perto;
      var lado = CELULA * cresce * k;
      var off = (CELULA * k - lado) / 2;
      var x = p.x * k + off, y = p.y * k + off;
      if (forca > 0.55 && p.r > (extra !== null ? 0.72 : 0.86)) amarelos.push(x, y, lado);
      else if (forca > 0.25 || perto > 0.3) claros.push(x, y, lado);
      else ctx.fillRect(x, y, lado, lado);
    }
    ctx.fillStyle = CLARO;
    for (i = 0; i < claros.length; i += 3) ctx.fillRect(claros[i], claros[i + 1], claros[i + 2], claros[i + 2]);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = AMARELO;
    for (i = 0; i < amarelos.length; i += 3) ctx.fillRect(amarelos[i], amarelos[i + 1], amarelos[i + 2], amarelos[i + 2]);
    ctx.globalAlpha = 1;
    c.parado = frente === null && extra === null && cx === null;
  }

  var ultimo = 0;
  function quadro(agora) {
    if (document.body.dataset.tela !== 'abertura' || document.hidden) { rodando = false; return; }
    requestAnimationFrame(quadro);
    if (agora - ultimo < 33) return; // 30 quadros por segundo bastam
    ultimo = agora;
    for (var i = 0; i < cantos.length; i++) {
      var c = cantos[i];
      c.rect = c.el.getBoundingClientRect();
      /* parado e sem nada mudando: não redesenha (o descanso custa zero) */
      var dentro = (agora - t0) % CICLO;
      var mexe = dentro < TRAVESSIA || ondaExtra !== null || cursor;
      if (mexe || !c.parado) desenhar(c, agora);
    }
  }
  function ligar() {
    if (rodando || !pontos) return;
    rodando = true;
    requestAnimationFrame(quadro);
  }

  function montar(svg) {
    pontos = ler(svg);
    if (pontos.length < 50) return;
    document.querySelectorAll('.ab-canto').forEach(function (el) {
      var cv = document.createElement('canvas');
      cv.setAttribute('aria-hidden', 'true');
      el.appendChild(cv);
      el.classList.add('vivo');
      cantos.push({ el: el, cv: cv, ctx: cv.getContext('2d'), k: 0, parado: false });
    });
    t0 = performance.now() - CICLO + 900; // a primeira onda passa logo depois da entrada do título
    /* liga quando a abertura aparece (ela pode voltar pelo "Voltar") */
    new MutationObserver(function () {
      if (document.body.dataset.tela === 'abertura') { cantos.forEach(function (c) { c.k = 0; c.parado = false; }); ligar(); }
    }).observe(document.body, { attributes: true, attributeFilter: ['data-tela'] });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) ligar(); });
    ligar();
  }

  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    window.addEventListener('mousemove', function (e) { cursor = { x: e.clientX, y: e.clientY }; }, { passive: true });
    document.addEventListener('mouseleave', function () { cursor = null; });
  }
  var remedir;
  window.addEventListener('resize', function () {
    clearTimeout(remedir);
    remedir = setTimeout(function () { cantos.forEach(function (c) { c.k = 0; c.parado = false; }); }, 150);
  });

  window.AUDACIA_GRAFISMO = { pulso: function () { ondaExtra = performance.now(); } };

  fetch('marca/canto-dither.svg').then(function (r) { return r.ok ? r.text() : ''; }).then(function (svg) {
    if (svg) montar(svg);
  }).catch(function () { /* fica a máscara parada */ });
})();
