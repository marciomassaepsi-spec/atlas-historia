"use strict";
{
  const $ = (id) => document.getElementById(id);

  /* ───────── séculos ───────── */

  const ROMANOS = "I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII XIX XX".split(" ");
  const SECULOS = [...Array.from({ length: 20 }, (_, i) => -2000 + i * 100), ...ROMANOS.map((_, i) => (i + 1) * 100)].map((ano) => {
    const n = Math.abs(ano) / 100;
    const ac = ano < 0;
    return {
      id: String(ano),
      ac,
      curto: ac ? String(-ano) : ROMANOS[n - 1],
      pe: ac ? "a.C." : String(ano),
      titulo: ac ? `${-ano} a.C.` : `Século ${ROMANOS[n - 1]}`,
      ano: ac ? `século ${ROMANOS[n - 1]} a.C.` : `mapa de ${ano}`,
      hash: ac ? `${-ano}-ac` : `seculo-${n}`,
    };
  });
  const noMapa = (s) => (s.ac ? `mapa de ${s.titulo}` : `mapa do ${s.titulo.replace("Século", "século")}`);
  const INICIAL = SECULOS.findIndex((s) => s.id === "200");
  const daHash = () => SECULOS.findIndex((s) => "#" + s.hash === location.hash);

  /* ───────── tintas do mapa ───────── */

  // Aguadas: verdete, goma-guta, carmim, índigo, siena, campeche, verde-bexiga, sépia.
  const TINTAS = {
    clara: {
      papel: "#f3f3ec", tinta: "#1d2324", tinta2: "#505a5b", fio: "rgba(29,35,36,.20)",
      mar: "#e3eae7", praia: ["#d5e1e0", "#c8d9da", "#bbd0d4"], onda: "rgba(31,66,82,.50)",
      semNome: "#eceade", risco: "rgba(29,35,36,.30)", halo: "rgba(243,243,236,.78)", destaque: "#97233c",
      aguadas: ["#3f9a80", "#e2b01e", "#c44764", "#4a6fb8", "#cf7a35", "#8760a8", "#93a324", "#8a6a50"],
      cheia: 0.5, leve: 0.24, borda: 0.62,
    },
    escura: {
      papel: "#14191b", tinta: "#e6e5da", tinta2: "#a9b0ab", fio: "rgba(230,229,218,.14)",
      mar: "#17242a", praia: ["#1a2c33", "#1d343d", "#213e48"], onda: "rgba(150,196,204,.38)",
      semNome: "#262c2b", risco: "rgba(230,229,218,.22)", halo: "rgba(20,25,27,.72)", destaque: "#ff9aa8",
      aguadas: ["#4db096", "#d9ab33", "#d25a77", "#6488d6", "#d28446", "#a47cc8", "#a3b23c", "#a88468"],
      cheia: 0.5, leve: 0.26, borda: 0.6,
    },
  };
  const noite = matchMedia("(prefers-color-scheme: dark)");
  const calmo = matchMedia("(prefers-reduced-motion: reduce)");
  let T = TINTAS.clara;
  const escolherTinta = () => {
    const tema = document.documentElement.dataset.theme;
    T = (tema ? tema === "dark" : noite.matches) ? TINTAS.escura : TINTAS.clara;
  };

  /* ───────── utilidades ───────── */

  // Tudo o que vem dos JSON entra como texto, nunca como HTML.
  const h = (tag, props, ...filhos) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const f of filhos.flat()) if (f != null && f !== false) e.append(f);
    return e;
  };
  const simplificar = (s) =>
    String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
  const entre = (v, a, b) => Math.max(a, Math.min(b, v));

  async function baixar(url, progresso) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    if (!progresso || !r.body) return r.json();
    const leitor = r.body.getReader();
    const partes = [];
    let bytes = 0;
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      partes.push(value);
      progresso((bytes += value.length));
    }
    return JSON.parse(await new Blob(partes).text());
  }
  // Guarda a promessa; se falhar, esquece, para poder tentar de novo.
  const guardado = new Map();
  const buscar = (url, progresso) => {
    if (!guardado.has(url)) {
      const p = baixar(url, progresso);
      p.catch(() => guardado.delete(url));
      guardado.set(url, p);
    }
    return guardado.get(url);
  };

  /* ───────── geometria ───────── */

  const LARGURA = 2000; // largura do mundo em unidades próprias; a tela só amplia
  let projecao, tracador, esfera, meridianos, ALTURA, rosa;

  function prepararProjecao() {
    projecao = d3.geoNaturalEarth1().precision(0.15).fitWidth(LARGURA, { type: "Sphere" });
    tracador = d3.geoPath(projecao);
    ALTURA = tracador.bounds({ type: "Sphere" })[1][1];
    esfera = new Path2D(tracador({ type: "Sphere" }));
    meridianos = new Path2D(tracador(d3.geoGraticule().step([15, 15]).extentMinor([[-180, -90], [180, 90]])()));
    rosa = rosaDosVentos(...projecao([88, -47]), 62);
  }

  // Recebe o traçado do d3 e guarda ao mesmo tempo o Path2D e os anéis.
  function tracar(geo) {
    const p = new Path2D();
    const aneis = [];
    let anel;
    d3.geoPath(projecao, {
      moveTo(x, y) { p.moveTo(x, y); aneis.push((anel = [[x, y]])); },
      lineTo(x, y) { p.lineTo(x, y); anel.push([x, y]); },
      closePath() { p.closePath(); },
      arc() {},
    })(geo);
    return { p, aneis };
  }

  const cortes = (anel, valor, eixo) => {
    const outro = 1 - eixo;
    const xs = [];
    for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
      const a = anel[i], b = anel[j];
      if (a[eixo] > valor !== b[eixo] > valor)
        xs.push(a[outro] + ((valor - a[eixo]) / (b[eixo] - a[eixo])) * (b[outro] - a[outro]));
    }
    return xs.sort((a, b) => a - b);
  };
  // Onde escrever o nome: a corda horizontal mais folgada do maior pedaço.
  function ancora(anel) {
    const [y0, y1] = d3.extent(anel, (p) => p[1]);
    let melhor = { x: anel[0][0], y: anel[0][1], w: 0, h: 0, nota: -1 };
    for (let i = 1; i < 16; i++) {
      const y = y0 + ((y1 - y0) * i) / 16;
      const xs = cortes(anel, y, 1);
      for (let j = 0; j + 1 < xs.length; j += 2) {
        const w = xs[j + 1] - xs[j];
        const x = xs[j] + w / 2;
        const ys = cortes(anel, x, 0);
        let alt = 0;
        for (let m = 0; m + 1 < ys.length; m += 2)
          if (ys[m] <= y && ys[m + 1] >= y) alt = 2 * Math.min(y - ys[m], ys[m + 1] - y);
        const nota = Math.min(w, alt * 3.5);
        if (nota > melhor.nota) melhor = { x, y, w, h: alt, nota };
      }
    }
    return melhor;
  }

  function rosaDosVentos(cx, cy, r) {
    const claro = new Path2D(), escuro = new Path2D(), fio = new Path2D();
    const pt = (ang, raio) => [cx + Math.sin(ang) * raio, cy - Math.cos(ang) * raio];
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const longo = i % 4 === 0 ? r : i % 2 === 0 ? r * 0.72 : r * 0.5;
      for (const [lado, alvo] of [[-1, claro], [1, escuro]]) {
        alvo.moveTo(cx, cy);
        alvo.lineTo(...pt(a, longo));
        alvo.lineTo(...pt(a + (lado * Math.PI) / 16, r * 0.24));
        alvo.closePath();
      }
    }
    for (const raio of [0.8, 0.84]) {
      fio.moveTo(cx + r * raio, cy);
      fio.arc(cx, cy, r * raio, 0, 7);
    }
    return { claro, escuro, fio, cx, cy, r };
  }

  /* ───────── dados de um século ───────── */

  let atlas = { cores: {}, comFicha: [] };
  let indice = null; // {id: [[NAME, nome em português, slug da ficha], ...]}

  function montarSeculo(id, topo, conteudo) {
    const colecao = topo.objects.terras;
    const nomes = conteudo?.nomes || {};
    const terras = topojson.feature(topo, colecao).features.map((f, i) => {
      const nome = f.properties?.NAME || "";
      const { p, aneis } = tracar(f);
      if (!aneis.length) return null;
      let maior = aneis[0], area = 0;
      const caixa = [Infinity, Infinity, -Infinity, -Infinity];
      for (const a of aneis) {
        const s = Math.abs(d3.polygonArea(a));
        if (s > area) [maior, area] = [a, s];
        for (const [x, y] of a) {
          caixa[0] = Math.min(caixa[0], x); caixa[1] = Math.min(caixa[1], y);
          caixa[2] = Math.max(caixa[2], x); caixa[3] = Math.max(caixa[3], y);
        }
      }
      const entrada = nomes[nome];
      return {
        i, nome, p, area, caixa, entrada,
        rotulo: entrada?.pt || nome,
        cheia: !!entrada?.ficha,
        cor: atlas.cores[nome] ?? 0,
        nucleo: [...d3.extent(maior, (q) => q[0]), ...d3.extent(maior, (q) => q[1])],
        polar: !nome && d3.geoCentroid(f)[1] < -62,
        ancora: nome ? ancora(maior) : null,
      };
    }).filter(Boolean);
    const pontos = (conteudo?.pontos || []).filter((p) => isFinite(p.lat) && isFinite(p.lon)).map((p) => {
      const [x, y] = projecao([p.lon, p.lat]);
      return { ponto: true, nome: "", rotulo: p.pt, entrada: p, cheia: !!p.ficha, x, y, nucleo: [x - 25, x + 25, y - 20, y + 20] };
    });
    const temNome = (g) => !!g.properties?.NAME;
    // Linhas cortadas em blocos com caixa própria: de perto, só os visíveis são riscados.
    const malha = (filtro) => {
      const linhas = topojson.mesh(topo, colecao, filtro).coordinates.map((c) => {
        const t = tracar({ type: "LineString", coordinates: c });
        const caixa = [Infinity, Infinity, -Infinity, -Infinity];
        for (const a of t.aneis) for (const [x, y] of a) {
          caixa[0] = Math.min(caixa[0], x); caixa[1] = Math.min(caixa[1], y);
          caixa[2] = Math.max(caixa[2], x); caixa[3] = Math.max(caixa[3], y);
        }
        return { p: t.p, caixa };
      });
      const chave = (l) => Math.floor((l.caixa[0] + l.caixa[2]) / 2 / (LARGURA / 8)) * 100 + Math.floor((l.caixa[1] + l.caixa[3]) / 2 / (LARGURA / 8));
      const blocos = new Map();
      for (const l of linhas) {
        let b = blocos.get(chave(l));
        if (!b) blocos.set(chave(l), (b = { p: new Path2D(), caixa: [Infinity, Infinity, -Infinity, -Infinity] }));
        b.p.addPath(l.p);
        for (const i of [0, 1]) b.caixa[i] = Math.min(b.caixa[i], l.caixa[i]);
        for (const i of [2, 3]) b.caixa[i] = Math.max(b.caixa[i], l.caixa[i]);
      }
      return [...blocos.values()];
    };
    // Na busca, cada nome aparece uma vez, mesmo com vários pedaços no mapa.
    const lugares = new Map();
    for (const t of [...terras].sort((a, b) => b.area - a.area)) if (t.nome && !lugares.has(t.nome)) lugares.set(t.nome, t);
    return {
      id, conteudo, terras, pontos,
      costa: malha((a, b) => a === b),
      fronteiras: malha((a, b) => a !== b && (temNome(a) || temNome(b))),
      rotulos: [...lugares.values()].sort((a, b) => b.area * (b.cheia ? 4 : 1) - a.area * (a.cheia ? 4 : 1)),
      lugares: [...pontos, ...lugares.values()]
        .map((lugar) => ({ lugar, chave: simplificar(`${lugar.rotulo} ${lugar.nome}`) }))
        .sort((a, b) => a.lugar.rotulo.localeCompare(b.lugar.rotulo, "pt")),
    };
  }

  /* ───────── gravura ───────── */

  const tela = $("mapa");
  const ctx = tela.getContext("2d");
  // Três telas fora de vista: o fundo nítido em uso, o que está sendo gravado
  // e o planeta inteiro em miniatura, que tapa as bordas durante o gesto.
  let fundo = document.createElement("canvas");
  let reserva = document.createElement("canvas");
  const geral = document.createElement("canvas");
  let vistaGeral = null, gravacao = 0, movendo = false;
  const RES_FUNDO = 1.4; // o desenho do mapa custa por pixel; os nomes seguem na resolução da tela
  const FOLGA = 0.14; // o fundo é maior que a tela, para arrastar sem buracos
  let vista = { x: 0, y: 0, k: 1 };
  let vistaFundo = null;
  let L = 0, A = 0, dpr = 1, escalaBase = 1, moldura = 26;
  let mundo = null; // século na tela
  let escolhido = null, apontado = null;
  let quadro = 0, espera = 0;

  const hachura = (() => {
    let feito, tinta;
    return () => {
      if (tinta === T) return feito;
      const c = document.createElement("canvas");
      c.width = c.height = 12;
      const g = c.getContext("2d");
      g.strokeStyle = T.risco;
      g.lineWidth = 1;
      for (const d of [-12, 0, 12]) {
        g.moveTo(d - 1, 13);
        g.lineTo(d + 13, -1);
      }
      g.stroke();
      tinta = T;
      return (feito = ctx.createPattern(c, "repeat"));
    };
  })();

  // Gerador: cada yield é um ponto onde o navegador pode respirar.
  function* gravura(alvo, v, mx, my, res) {
    const lw = Math.round((L + 2 * mx) * res), lh = Math.round((A + 2 * my) * res);
    if (alvo.width !== lw || alvo.height !== lh) [alvo.width, alvo.height] = [lw, lh];
    const cf = alvo.getContext("2d");
    const { x, y, k } = v;
    const px = 1 / k; // um pixel da tela em unidades do mapa
    cf.setTransform(1, 0, 0, 1, 0, 0);
    cf.fillStyle = T.papel;
    cf.fillRect(0, 0, lw, lh);
    cf.setTransform(k * res, 0, 0, k * res, (x + mx) * res, (y + my) * res);
    cf.lineJoin = "round";
    const risco = (p, cor, esp) => { cf.strokeStyle = cor; cf.lineWidth = esp * px; cf.stroke(p); };
    const vx0 = -(x + mx) / k, vy0 = -(y + my) / k, vx1 = vx0 + (L + 2 * mx) / k, vy1 = vy0 + (A + 2 * my) / k;
    const folga = 30 * px;
    const naVista = (t) => t.caixa[0] < vx1 + folga && t.caixa[2] > vx0 - folga && t.caixa[1] < vy1 + folga && t.caixa[3] > vy0 - folga;
    function* riscos(blocos, cor, esp) {
      for (const b of blocos) if (naVista(b)) { risco(b.p, cor, esp); yield; }
    }

    cf.fillStyle = T.mar;
    cf.fill(esfera);
    if (mundo) {
      cf.save();
      cf.clip(esfera);
      // linhas d'água: cada traço largo deixa à mostra só a beirada do anterior
      const passo = entre(L / 420, 1.7, 3) * Math.min(1.5, Math.sqrt(k / escalaBase));
      const ondas = [];
      const costa = mundo.costa.filter(naVista);
      T.praia.forEach((cor, i) => {
        if (i % 2) return; // duas linhas d'água bastam, cada uma custa caro
        const d = (3 - i) * passo * 2;
        ondas.push([T.onda, d + 1.1], [cor, d - 0.3]);
      });
      for (const [cor, esp] of ondas) yield* riscos(costa, cor, esp);
      risco(meridianos, T.fio, 0.7);
      cf.restore();
      gravarRosa(cf, px);

      const visiveis = mundo.terras.filter(naVista);
      const riscado = hachura();
      riscado.setTransform(new DOMMatrix().scale(px / Math.min(res, 1.5)));
      for (const t of visiveis) {
        yield;
        riscado.setTransform(new DOMMatrix().scale(px / Math.min(res, 1.5)));
        cf.fillStyle = t.nome ? T.papel : T.semNome;
        cf.fill(t.p);
        if (!t.nome) {
          cf.fillStyle = riscado;
          cf.fill(t.p);
          continue;
        }
        const cor = T.aguadas[t.cor];
        cf.fillStyle = cor;
        cf.globalAlpha = t.cheia ? T.cheia : T.leve;
        cf.fill(t.p);
        // a aguada junta na beirada: contorno grosso só do lado de dentro
        const lado = Math.min(t.caixa[2] - t.caixa[0], t.caixa[3] - t.caixa[1]) * k;
        if (lado > 7) {
          cf.save();
          cf.clip(t.p);
          cf.globalAlpha = T.borda * (t.cheia ? 1 : 0.72);
          cf.strokeStyle = cor;
          cf.lineWidth = entre(lado / 9, 3, 9) * px;
          cf.stroke(t.p);
          cf.restore();
        }
        cf.globalAlpha = 1;
      }
      risco(meridianos, T.fio, 0.35);
      yield* riscos(mundo.fronteiras, T.tinta2, 0.7);
      yield* riscos(mundo.costa, T.tinta, 0.9);
    }
    risco(esfera, T.tinta, 1.2);
  }

  const cancelarGravacao = () => { cancelAnimationFrame(gravacao); gravacao = 0; };
  function executar(etapas, fim) {
    const passo = () => {
      const limite = performance.now() + 7;
      do {
        if (etapas.next().done) { gravacao = 0; return fim(); }
      } while (performance.now() < limite);
      gravacao = requestAnimationFrame(passo);
    };
    gravacao = requestAnimationFrame(passo);
  }
  const margens = () => [Math.round(L * FOLGA), Math.round(A * FOLGA)];
  function gravarGeral() {
    if (vistaGeral || !mundo) return;
    const k = escalaBase;
    const v = { k, x: (L - LARGURA * k) / 2, y: (A - ALTURA * k) / 2 };
    executar(gravura(geral, v, 0, 0, 1), () => (vistaGeral = v));
  }
  function gravarFundo() {
    cancelarGravacao();
    const v = { ...vista }, [mx, my] = margens();
    executar(gravura(reserva, v, mx, my, Math.min(dpr, RES_FUNDO)), () => {
      [fundo, reserva] = [reserva, fundo];
      vistaFundo = { ...v, mx, my };
      pedir();
      gravarGeral();
    });
  }

  function gravarRosa(cf, px) {
    cf.globalAlpha = 0.6;
    cf.fillStyle = T.papel;
    cf.fill(rosa.claro);
    cf.fillStyle = T.tinta2;
    cf.fill(rosa.escuro);
    cf.strokeStyle = T.tinta2;
    cf.lineWidth = 0.7 * px;
    cf.stroke(rosa.claro);
    cf.stroke(rosa.fio);
    cf.fillStyle = T.tinta2;
    cf.font = `${rosa.r * 0.34}px "IM Fell DW Pica", serif`;
    cf.textAlign = "center";
    cf.textBaseline = "alphabetic";
    cf.fillText("N", rosa.cx, rosa.cy - rosa.r * 1.08);
    cf.globalAlpha = 1;
  }

  const fonte = (cheia, px) => (cheia ? `500 ${px}px Alegreya, Georgia, serif` : `italic 400 ${px}px Alegreya, Georgia, serif`);
  // Quebras possíveis de um nome em 1 a 3 linhas, medidas a 100px.
  const quebras = new Map();
  function quebrar(texto, cheia) {
    const chave = cheia + texto;
    if (quebras.has(chave)) return quebras.get(chave);
    ctx.font = fonte(cheia, 100);
    const larg = (s) => ctx.measureText(s).width / 100;
    const palavras = texto.split(/\s+/);
    const opcoes = [];
    for (let n = 1; n <= Math.min(3, palavras.length); n++) {
      const meta = larg(texto) / n;
      const linhas = [""];
      for (const p of palavras) {
        const atual = linhas[linhas.length - 1];
        const junto = atual ? `${atual} ${p}` : p;
        if (atual && linhas.length < n && larg(junto) > meta * 1.12) linhas.push(p);
        else linhas[linhas.length - 1] = junto;
      }
      opcoes.push({ linhas, w: Math.max(...linhas.map(larg)) });
    }
    quebras.set(chave, opcoes);
    return opcoes;
  }

  let caixasDeNomes = []; // nomes escritos no quadro atual, também clicáveis
  // Escrever texto com halo é caro; cada nome é desenhado uma vez e depois copiado.
  const figurinhas = new Map();
  function figurinha(alvo, linhas, fs, larg) {
    const chave = `${alvo.cheia}|${fs}|${linhas.join("/")}`;
    let f = figurinhas.get(chave);
    if (f) return f;
    if (figurinhas.size > 900) figurinhas.clear();
    const alt = fs * 1.02;
    const w = Math.ceil(larg + fs), h = Math.ceil(linhas.length * alt + fs * 0.6);
    const c = document.createElement("canvas");
    c.width = Math.ceil(w * dpr);
    c.height = Math.ceil(h * dpr);
    const g = c.getContext("2d");
    g.scale(dpr, dpr);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.font = fonte(alvo.cheia, fs);
    g.strokeStyle = T.halo;
    g.lineWidth = 3;
    g.fillStyle = T.tinta;
    linhas.forEach((s, i) => {
      const ly = h / 2 + (i - (linhas.length - 1) / 2) * alt;
      g.strokeText(s, w / 2, ly);
      g.fillText(s, w / 2, ly);
    });
    figurinhas.set(chave, (f = { c, w, h }));
    return f;
  }

  function escreverNomes() {
    const { x, y, k } = vista;
    const caixas = [];
    const livre = (c) => !caixas.some((o) => c[0] < o[2] && c[2] > o[0] && c[1] < o[3] && c[3] > o[1]);
    const teto = L < 700 ? 21 : 27;
    const perto = k / escalaBase;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const antes = movendo && new Set(caixasDeNomes.map((n) => n.alvo));
    caixasDeNomes = [];
    const escrever = (alvo, linhas, fs, cx, cy, larg) => {
      const alt = fs * 1.02;
      const c = [cx - larg / 2 - 3, cy - (linhas.length * alt) / 2 - 1, cx + larg / 2 + 3, cy + (linhas.length * alt) / 2 + 1];
      if (c[2] < 0 || c[0] > L || c[3] < 0 || c[1] > A || !livre(c)) return false;
      // nome miúdo cortado pela moldura só atrapalha
      if (fs <= 14 && (c[0] < moldura || c[2] > L - moldura)) return false;
      caixas.push(c);
      caixasDeNomes.push({ c, alvo });
      const f = figurinha(alvo, linhas, Math.round(fs * 2) / 2, larg);
      ctx.drawImage(f.c, cx - f.w / 2, cy - f.h / 2, f.w, f.h);
      return true;
    };
    for (const p of mundo.pontos) caixas.push([p.x * k + x - 9, p.y * k + y - 9, p.x * k + x + 9, p.y * k + y + 9]);
    const apertados = [];
    for (const t of mundo.rotulos) {
      if (antes && !antes.has(t)) continue;
      const a = t.ancora;
      const cx = a.x * k + x, cy = a.y * k + y;
      if (cx < 0 || cx > L || cy < 0 || cy > A) continue;
      let melhor = null;
      for (const o of quebrar(t.rotulo, t.cheia)) {
        const cabe = Math.min((a.w * k * 0.88) / o.w, (a.h * k * 0.86) / (o.linhas.length * 1.02));
        if (!melhor || cabe > melhor.cabe) melhor = { ...o, cabe };
      }
      if (melhor.cabe < 13) {
        if (melhor.cabe > (perto > 9 ? 2.5 : perto > 4 ? 5 : 8)) apertados.push([t, melhor, cx, cy]);
        continue;
      }
      const fs = Math.min(teto, 13 + (melhor.cabe - 13) * 0.42);
      escrever(t, melhor.linhas, fs, cx, cy, melhor.w * fs);
    }
    for (const p of mundo.pontos) {
      const cx = p.x * k + x, cy = p.y * k + y;
      const w = quebrar(p.rotulo, p.cheia)[0].w * 14;
      escrever(p, [p.rotulo], 14, cx + 12 + w / 2, cy, w) ||
        escrever(p, [p.rotulo], 14, cx - 12 - w / 2, cy, w) ||
        escrever(p, [p.rotulo], 14, cx, cy + 17, w);
    }
    for (const [t, m, cx, cy] of apertados) escrever(t, m.linhas, 13, cx, cy, m.w * 13);
  }

  function gravarPontos() {
    for (const p of mundo.pontos) {
      const cx = p.x * vista.k + vista.x, cy = p.y * vista.k + vista.y;
      const forte = p === escolhido || p === apontado;
      ctx.beginPath();
      ctx.arc(cx, cy, forte ? 7.5 : 6, 0, 7);
      ctx.fillStyle = T.papel;
      ctx.fill();
      ctx.lineWidth = forte ? 2.4 : 1.5;
      ctx.strokeStyle = forte ? T.destaque : T.tinta;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 2.2, 0, 7);
      ctx.fillStyle = forte ? T.destaque : T.tinta;
      ctx.fill();
    }
  }

  const mesmos = (alvo) => (!alvo || alvo.ponto ? [] : alvo.nome ? mundo.terras.filter((t) => t.nome === alvo.nome) : [alvo]);
  function gravarDestaque(alvo, esp, cor) {
    const { x, y, k } = vista;
    ctx.setTransform(k * dpr, 0, 0, k * dpr, x * dpr, y * dpr);
    ctx.lineJoin = "round";
    for (const t of mesmos(alvo)) {
      ctx.strokeStyle = cor;
      ctx.lineWidth = esp / k;
      ctx.stroke(t.p);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Moldura graduada: casas pretas e brancas marcam os graus reais da vista.
  function gravarMoldura() {
    const m = moldura, faixa = 5, { x, y, k } = vista;
    ctx.fillStyle = T.papel;
    ctx.fillRect(0, 0, L, m);
    ctx.fillRect(0, A - m, L, m);
    ctx.fillRect(0, 0, m, A);
    ctx.fillRect(L - m, 0, m, A);
    const latMeio = entre(projecao.invert([LARGURA / 2, (A / 2 - y) / k])?.[1] || 0, -80, 80);
    const pxGrau = ((projecao([1, latMeio])[0] - projecao([0, latMeio])[0]) * k);
    const passo = [30, 15, 10, 5, 2, 1].filter((s) => s * pxGrau > 46).pop() || 30;
    const px = (l) => projecao([l, latMeio])[0] * k + x;
    const py = (f) => projecao([0, f])[1] * k + y;
    const letras = m > 20;
    ctx.font = "13px Alegreya, Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = T.tinta;
    const casa = (a, b, i, horizontal) => {
      const fim = (horizontal ? L : A) - m;
      const [p, q] = [entre(a, m, fim), entre(b, m, fim)];
      if (q <= p || i % 2) return;
      if (horizontal) {
        ctx.fillRect(p, m - faixa, q - p, faixa);
        ctx.fillRect(p, A - m, q - p, faixa);
      } else {
        ctx.fillRect(m - faixa, p, faixa, q - p);
        ctx.fillRect(L - m, p, faixa, q - p);
      }
    };
    for (let g = -180, i = 0; g < 180; g += passo, i++) {
      casa(px(g), px(g + passo), i, true);
      const q = px(g);
      if (letras && q > m + 20 && q < L - m - 20) {
        const s = g ? `${Math.abs(g)}°${g < 0 ? " O" : " L"}` : "0°";
        ctx.fillText(s, q, (m - faixa) / 2 + 1);
        ctx.fillText(s, q, A - (m - faixa) / 2);
      }
    }
    for (let g = 90, i = 0; g > -90; g -= passo, i++) {
      casa(py(g), py(g - passo), i, false);
      const q = py(g);
      if (letras && q > m + 24 && q < A - m - 24) {
        const s = g ? `${Math.abs(g)}° ${g < 0 ? "S" : "N"}` : "0°";
        for (const [lx, giro] of [[(m - faixa) / 2, -1], [L - (m - faixa) / 2, 1]]) {
          ctx.save();
          ctx.translate(lx, q);
          ctx.rotate((giro * Math.PI) / 2);
          ctx.fillText(s, 0, 1);
          ctx.restore();
        }
      }
    }
    ctx.strokeStyle = T.tinta;
    ctx.lineWidth = 1;
    ctx.strokeRect(m - 0.5, m - 0.5, L - 2 * m + 1, A - 2 * m + 1);
    ctx.strokeRect(m - faixa - 0.5, m - faixa - 0.5, L - 2 * (m - faixa) + 1, A - 2 * (m - faixa) + 1);
  }

  const colar = (img, v, mx, my) => {
    const s = vista.k / v.k;
    ctx.drawImage(img, vista.x - (v.x + mx) * s, vista.y - (v.y + my) * s, (L + 2 * mx) * s, (A + 2 * my) * s);
  };
  function cobreATela(f) {
    if (!f) return false;
    const r = vista.k / f.k;
    const x = vista.x - (f.x + f.mx) * r, y = vista.y - (f.y + f.my) * r;
    return x <= 0 && y <= 0 && x + (L + 2 * f.mx) * r >= L && y + (A + 2 * f.my) * r >= A;
  }
  function compor() {
    quadro = 0;
    if (!L || !projecao) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = T.papel;
    ctx.fillRect(0, 0, L, A);
    const f = vistaFundo;
    // A miniatura só entra quando o fundo nítido deixa alguma borda à mostra.
    if (vistaGeral && !cobreATela(f)) colar(geral, vistaGeral, 0, 0);
    if (f) colar(fundo, f, f.mx, f.my);
    if (mundo) {
      if (apontado && apontado !== escolhido && !movendo) gravarDestaque(apontado, 2, T.tinta);
      if (escolhido) {
        gravarDestaque(escolhido, 5.5, T.papel);
        gravarDestaque(escolhido, 2.6, T.destaque);
      }
      escreverNomes();
      gravarPontos();
    }
    gravarMoldura();
  }
  const pedir = () => { if (!quadro) quadro = requestAnimationFrame(compor); };
  // Redesenha o fundo nítido quando o mapa fica quieto.
  function assentar(ms = 220) {
    clearTimeout(espera);
    cancelarGravacao();
    espera = setTimeout(() => {
      if (movendo || !L || !projecao) return;
      const f = vistaFundo;
      if (f && f.k === vista.k && f.x === vista.x && f.y === vista.y) gravarGeral();
      else gravarFundo();
    }, ms);
  }
  const regravar = () => { vistaFundo = vistaGeral = null; pedir(); assentar(0); };

  /* ───────── aproximar e arrastar ───────── */

  let zoom, selecao;
  function prender(t) {
    // No todo o mapa fica centrado; de perto, ou com a ficha aberta, pode passar da borda.
    const a = 1 - 0.5 * ($("ficha").hidden ? entre((t.k / escalaBase - 1) / 1.2, 0, 1) : 1);
    const eixo = (desl, tam, total) => {
      const meia = (tam / 2 / t.k) * a;
      const centro = (tam / 2 - desl) / t.k;
      const c = meia * 2 >= total ? total / 2 : entre(centro, meia, total - meia);
      return tam / 2 - c * t.k;
    };
    return d3.zoomIdentity.translate(eixo(t.x, L, LARGURA), eixo(t.y, A, ALTURA)).scale(t.k);
  }
  function prepararZoom() {
    selecao = d3.select(tela);
    zoom = d3.zoom()
      .extent(() => [[0, 0], [L, A]])
      .constrain(prender)
      .on("start", () => { movendo = true; clearTimeout(espera); cancelarGravacao(); })
      .on("end", () => { movendo = false; pedir(); assentar(); })
      .on("zoom", (e) => {
        vista = { x: e.transform.x, y: e.transform.y, k: e.transform.k };
        $("dica").hidden = true;
        pedir();
      });
    selecao.call(zoom).on("dblclick.zoom", null);
  }
  const vistaDoTodo = () => prender(d3.zoomIdentity.scale(escalaBase));
  // Numa tela em pé, começa mais perto, com o mapa ocupando a altura.
  function vistaInicial() {
    const k = Math.max(escalaBase, Math.min(((A - 2 * moldura) * 0.76) / ALTURA, escalaBase * 2.6));
    if (k < escalaBase * 1.15) return vistaDoTodo();
    const [cx, cy] = projecao([38, 14]);
    return prender(d3.zoomIdentity.translate(L / 2 - cx * k, A * 0.355 - cy * k).scale(k));
  }
  function irPara(t, ms = 750) {
    selecao.interrupt();
    if (calmo.matches || !ms) selecao.call(zoom.transform, t);
    else selecao.transition().duration(ms).call(zoom.transform, t);
  }
  // Parte da tela que a ficha não cobre.
  function areaLivre() {
    const m = moldura;
    const livre = { x0: m, y0: m, x1: L - m, y1: A - m };
    if ($("ficha").hidden) return livre;
    const f = $("ficha").getBoundingClientRect(), t = tela.getBoundingClientRect();
    if (f.width > t.width * 0.8) livre.y1 = Math.max(m + 80, f.top - t.top);
    else livre.x1 = f.left - t.left;
    return livre;
  }
  function voarAte(alvo) {
    const [x0, x1, y0, y1] = alvo.nucleo;
    const v = areaLivre();
    // se couber, pousa ao lado da cartela, não atrás dela
    const cartela = $("cartela");
    const lado = cartela.offsetLeft + cartela.offsetWidth;
    if (v.x1 - lado > 380) v.x0 = lado;
    const k = entre(
      Math.min((v.x1 - v.x0) / (x1 - x0 || 1), (v.y1 - v.y0) / (y1 - y0 || 1)) * 0.6,
      escalaBase * 1.2, escalaBase * 14,
    );
    irPara(prender(d3.zoomIdentity
      .translate((v.x0 + v.x1) / 2 - ((x0 + x1) / 2) * k, (v.y0 + v.y1) / 2 - ((y0 + y1) / 2) * k).scale(k)));
  }
  function desviarDaFicha(px, py) {
    const v = areaLivre();
    const dx = px > v.x1 - 40 ? (v.x0 + v.x1) / 2 - px : 0;
    const dy = py > v.y1 - 40 ? (v.y0 + v.y1) / 2 - py : 0;
    if (dx || dy) irPara(prender(d3.zoomIdentity.translate(vista.x + dx, vista.y + dy).scale(vista.k)), 400);
  }

  function medir() {
    const r = $("prancha").getBoundingClientRect();
    if (!r.width || !r.height) return;
    const primeira = !L;
    const antes = { L, A, base: escalaBase };
    L = r.width; A = r.height;
    dpr = Math.min(devicePixelRatio || 1, 2);
    tela.width = Math.round(L * dpr);
    tela.height = Math.round(A * dpr);
    moldura = L >= 960 && A > 500 ? 26 : 12;
    const sobra = moldura + (moldura > 20 ? 10 : 6);
    escalaBase = Math.min((L - 2 * sobra) / LARGURA, (A - 2 * sobra) / ALTURA);
    zoom.scaleExtent([escalaBase, escalaBase * 45]);
    let t;
    if (primeira) t = vistaInicial();
    else {
      const k = Math.max(escalaBase, vista.k * (vista.k <= antes.base * 1.01 ? 0 : 1));
      const cx = (antes.L / 2 - vista.x) / vista.k, cy = (antes.A / 2 - vista.y) / vista.k;
      t = prender(d3.zoomIdentity.translate(L / 2 - cx * k, A / 2 - cy * k).scale(k));
    }
    selecao.call(zoom.transform, t);
    regravar();
  }

  /* ───────── achar o que está sob o dedo ───────── */

  function sob(px, py) {
    const { x, y, k } = vista;
    const mx = (px - x) / k, my = (py - y) / k;
    let achado = null;
    for (const t of mundo.terras) {
      const c = t.caixa;
      if (mx < c[0] || mx > c[2] || my < c[1] || my > c[3]) continue;
      if (ctx.isPointInPath(t.p, mx, my) && (!achado || t.area < achado.area)) achado = t;
    }
    return achado;
  }
  function achar(px, py, folga) {
    if (!mundo || px < moldura || py < moldura || px > L - moldura || py > A - moldura) return null;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    let melhor = null, perto = folga + 6;
    for (const p of mundo.pontos) {
      const d = Math.hypot(p.x * vista.k + vista.x - px, p.y * vista.k + vista.y - py);
      if (d < perto) [melhor, perto] = [p, d];
    }
    if (melhor) return melhor;
    const direto = sob(px, py);
    if (direto?.nome) return direto;
    // Ilhotas são difíceis de acertar: procura em volta.
    for (let r = 4; r <= folga; r += 4)
      for (let a = 0; a < 8; a++) {
        const t = sob(px + Math.cos((a * Math.PI) / 4) * r, py + Math.sin((a * Math.PI) / 4) * r);
        if (t?.nome) return t;
      }
    const escrito = caixasDeNomes.find(({ c }) => px > c[0] && px < c[2] && py > c[1] && py < c[3]);
    return escrito?.alvo || direto;
  }
  const nomeDe = (alvo) => alvo.rotulo?.trim() || (alvo.polar ? "Antártida" : "Sem nome no mapa-base");

  function ligarMapa() {
    let ultimo = null;
    const examinar = () => {
      const e = ultimo;
      ultimo = null;
      if (!e || movendo) return;
      const novo = achar(e.offsetX, e.offsetY, 6);
      const dica = $("dica");
      dica.hidden = !novo;
      if (novo) {
        dica.textContent = nomeDe(novo);
        const w = dica.offsetWidth, alt = dica.offsetHeight;
        const dx = e.offsetX + 16 + w > L ? e.offsetX - w - 10 : e.offsetX + 16;
        const dy = e.offsetY + 20 + alt > A ? e.offsetY - alt - 8 : e.offsetY + 18;
        dica.style.transform = `translate(${dx}px, ${dy}px)`;
      }
      tela.classList.toggle("sobre", !!novo);
      if (novo !== apontado) { apontado = novo; pedir(); }
    };
    tela.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch" || e.buttons) return;
      if (!ultimo) requestAnimationFrame(examinar);
      ultimo = { offsetX: e.offsetX, offsetY: e.offsetY };
    });
    tela.addEventListener("pointerleave", () => {
      ultimo = null;
      $("dica").hidden = true;
      if (apontado) { apontado = null; pedir(); }
    });
    let tipo = "mouse";
    tela.addEventListener("pointerdown", (e) => (tipo = e.pointerType));
    tela.addEventListener("click", (e) => {
      const alvo = achar(e.offsetX, e.offsetY, tipo === "touch" ? 18 : 6);
      if (!alvo) return fechar(false);
      $("dica").hidden = true;
      abrir(alvo);
      desviarDaFicha(e.offsetX, e.offsetY);
    });
  }

  /* ───────── ficha ───────── */

  const SELOS = { arq: "Arqueologia", txt: "Texto da época", ambos: "Os dois" };
  const selo = (base) => (SELOS[base] ? h("span", { class: `selo ${base}` }, SELOS[base]) : null);
  const itens = (lista) =>
    h("ul", { class: "itens" }, (lista || []).map((i) => h("li", null, h("p", null, i.texto), selo(i.base))));
  const fontes = (lista) => {
    const boas = (lista || []).filter((f) => /^https?:\/\//.test(f.url || ""));
    return boas.length
      ? [h("h3", null, "Fontes"),
         h("ul", { class: "fontes" }, boas.map((f) => h("li", null, h("a", { href: f.url, target: "_blank", rel: "noopener" }, f.titulo || f.url))))]
      : [];
  };
  const secao = (titulo, corpo) => (corpo ? [h("h3", null, titulo), typeof corpo === "string" ? h("p", null, corpo) : corpo] : []);
  const cabeca = (texto) => h("h2", { id: "ficha-titulo", tabindex: "-1" }, texto);

  function fichaCompleta(f, alvo) {
    const grau = { baixa: 1, media: 2, alta: 3 }[f.confianca];
    return [
      cabeca(f.titulo || nomeDe(alvo)),
      f.periodo && h("p", { class: "periodo" }, f.periodo),
      alvo.entrada.nota && h("p", { class: "aviso" }, alvo.entrada.nota),
      h("p", { class: "resumo" }, f.resumo || ""),
      f.povos?.length && secao("Povos", itens(f.povos)),
      f.costumes?.length && secao("Costumes", itens(f.costumes)),
      secao("Governo", f.governo),
      secao("Economia", f.economia),
      f.evidencias?.length && secao("O que a arqueologia encontrou",
        h("ul", { class: "itens" }, f.evidencias.map((e) => h("li", { class: "achado" }, h("b", null, e.achado), h("p", null, e.mostra))))),
      secao("Até onde ia", f.fronteira),
      grau && [
        h("h3", null, "Grau de confiança"),
        h("p", { class: "grau" }, h("span", { "aria-hidden": "true" }, [1, 2, 3].map((n) => h("i", { class: n <= grau && "cheio" }))),
          { baixa: "Baixa", media: "Média", alta: "Alta" }[f.confianca]),
        f.confianca_motivo && h("p", null, f.confianca_motivo),
      ],
      fontes(f.fontes),
    ];
  }
  function fichaCurta(c, alvo) {
    return [
      cabeca(nomeDe(alvo)),
      alvo.entrada.nota && h("p", { class: "aviso" }, alvo.entrada.nota),
      h("p", { class: "resumo" }, c.texto || ""),
      selo(c.base),
      fontes(c.fontes),
    ];
  }
  function fichaVazia(alvo) {
    const s = SECULOS[atual];
    if (alvo.nome || alvo.ponto)
      return [
        cabeca(nomeDe(alvo)),
        alvo.entrada?.nota && h("p", { class: "aviso" }, alvo.entrada.nota),
        h("p", { class: "resumo" }, `Ainda não temos uma ficha para este lugar no ${noMapa(s)}.`),
        h("p", null, "Tente outro século na régua ou um território vizinho."),
      ];
    if (alvo.polar)
      return [
        cabeca("Antártida"),
        h("p", { class: "resumo" }, "Não se conhece sinal de povoamento humano neste continente antes das expedições do século XIX."),
      ];
    return [
      cabeca("Sem nome no mapa-base"),
      h("p", { class: "resumo" }, "O mapa que usamos como base não registra aqui um Estado ou povo com nome neste século."),
      h("p", null, "Isso não quer dizer que a terra estava vazia. Muitos povos viveram em lugares que os mapas históricos ainda não descrevem, por falta de pesquisa ou porque não deixaram registro escrito."),
      h("p", null, "Os territórios coloridos em volta têm informações."),
    ];
  }

  // O mesmo lugar no século mais próximo, antes (-1) ou depois (+1).
  function vizinhoNoTempo(alvo, passo) {
    if (!indice || (!alvo.nome && !alvo.ponto)) return null;
    const slug = alvo.entrada?.ficha;
    for (let i = atual + passo; SECULOS[i]; i += passo) {
      const linhas = indice[SECULOS[i].id] || [];
      const linha =
        (alvo.nome && linhas.find((l) => l[0] === alvo.nome)) ||
        (slug && linhas.find((l) => l[2] === slug)) ||
        (alvo.ponto && linhas.find((l) => !l[0] && l[1] === alvo.rotulo));
      if (linha) return { i, linha };
    }
    return null;
  }
  function viagem(alvo) {
    const botoes = [-1, 1].map((passo) => {
      const v = vizinhoNoTempo(alvo, passo);
      if (!v) return null;
      const quando = SECULOS[v.i].titulo;
      return h("button", { type: "button", onclick: () => viajar(v) }, passo < 0 ? `Antes: ${quando}` : `Depois: ${quando}`);
    });
    return botoes.some(Boolean) ? h("div", { class: "viagem", role: "group", "aria-label": "Este lugar em outros séculos" }, botoes) : null;
  }
  const lugarDaLinha = ([nome, pt, slug]) => {
    const l = mundo.lugares.map((q) => q.lugar);
    return (nome ? l.find((q) => q.nome === nome) : l.find((q) => q.ponto && q.rotulo === pt)) ||
      (slug && l.find((q) => q.entrada?.ficha === slug)) || null;
  };
  async function viajar({ i, linha }) {
    if (!(await mostrar(i, { manter: true }))) return;
    const alvo = lugarDaLinha(linha);
    if (alvo) { abrir(alvo); voarAte(alvo); }
  }

  let voltarPara = null;
  function mostrarFicha(nos, focar = true) {
    const ficha = $("ficha"), corpo = $("ficha-corpo");
    if (ficha.hidden) {
      const foco = document.activeElement;
      voltarPara = foco && foco !== document.body ? foco : tela;
    }
    corpo.replaceChildren(...nos.flat(3).filter(Boolean));
    corpo.scrollTop = 0;
    ficha.hidden = false;
    if (focar) $("ficha-titulo").focus({ preventScroll: true });
  }
  function abrir(alvo, focar = true) {
    escolhido = alvo;
    const c = mundo.conteudo;
    const f = alvo.entrada?.ficha && c?.fichas?.[alvo.entrada.ficha];
    const n = alvo.entrada?.curta && c?.curtas?.[alvo.entrada.curta];
    const nos = f ? fichaCompleta(f, alvo) : n ? fichaCurta(n, alvo) : fichaVazia(alvo);
    const s = SECULOS[atual];
    nos.push(viagem(alvo));
    if (alvo.nome.trim() && alvo.nome !== alvo.rotulo)
      nos.push(h("p", { class: "miudo" }, `${s.titulo}. Nome no mapa-base: `, h("span", { lang: "en" }, alvo.nome), "."));
    mostrarFicha(nos, focar);
    $("abrir-sobre").setAttribute("aria-expanded", "false");
    pedir();
  }
  function fechar(devolver = true) {
    if ($("ficha").hidden) return;
    devolver ||= $("ficha").contains(document.activeElement);
    $("ficha").hidden = true;
    $("ficha").classList.remove("alta");
    $("puxador").setAttribute("aria-label", "Aumentar a ficha");
    $("abrir-sobre").setAttribute("aria-expanded", "false");
    escolhido = null;
    if (devolver) (voltarPara?.isConnected ? voltarPara : tela).focus({ preventScroll: true });
    irPara(prender(d3.zoomIdentity.translate(vista.x, vista.y).scale(vista.k)), 300);
    pedir();
  }

  function ligarFicha() {
    $("fechar").onclick = () => fechar();
    $("abrir-sobre").onclick = () => {
      if ($("abrir-sobre").getAttribute("aria-expanded") === "true") return fechar();
      escolhido = null;
      mostrarFicha([...$("sobre").content.cloneNode(true).children]);
      $("abrir-sobre").setAttribute("aria-expanded", "true");
      pedir();
    };
    const ficha = $("ficha"), puxador = $("puxador");
    const altura = (alta) => {
      ficha.classList.toggle("alta", alta);
      puxador.setAttribute("aria-label", alta ? "Diminuir a ficha" : "Aumentar a ficha");
    };
    let y0 = null, arrastou = false;
    puxador.addEventListener("pointerdown", (e) => {
      y0 = e.clientY;
      arrastou = false;
      puxador.setPointerCapture(e.pointerId);
    });
    puxador.addEventListener("pointerup", (e) => {
      const d = y0 === null ? 0 : e.clientY - y0;
      y0 = null;
      if (Math.abs(d) < 24) return;
      arrastou = true;
      if (d < 0) altura(true);
      else if (ficha.classList.contains("alta")) altura(false);
      else fechar(false);
    });
    puxador.addEventListener("click", () => {
      if (!arrastou) altura(!ficha.classList.contains("alta"));
      arrastou = false;
    });
  }

  /* ───────── busca ───────── */

  function ligarBusca() {
    const campo = $("busca"), lista = $("achados");
    let opcoes = [], marcada = -1;

    const recolher = () => {
      lista.hidden = true;
      marcada = -1;
      campo.setAttribute("aria-expanded", "false");
      campo.removeAttribute("aria-activedescendant");
    };
    const marcar = (i) => {
      const els = lista.querySelectorAll("[role=option]");
      els[marcada]?.setAttribute("aria-selected", "false");
      marcada = i;
      els[i]?.setAttribute("aria-selected", "true");
      els[i]?.scrollIntoView({ block: "nearest" });
      if (els[i]) campo.setAttribute("aria-activedescendant", els[i].id);
    };
    const escolher = async (o) => {
      recolher();
      campo.value = "";
      campo.blur();
      if (o.i !== undefined) return viajar(o);
      voltarPara = tela;
      abrir(o.lugar);
      voarAte(o.lugar);
    };
    const achar = () => {
      if (!mundo) return;
      const q = simplificar(campo.value.trim());
      // quem começa pela busca vem antes de quem só a contém
      const nota = (chave) => (chave.startsWith(q) ? 0 : chave.includes(" " + q) ? 1 : chave.includes(q) ? 2 : 9);
      const aqui = mundo.lugares.map((l) => ({ ...l, n: q ? nota(l.chave) : 0 })).filter((l) => l.n < 9);
      if (q) aqui.sort((a, b) => a.n - b.n);
      const fora = [];
      if (q.length > 1 && indice) {
        const vistos = new Map();
        SECULOS.forEach((s, i) => {
          if (i === atual) return;
          for (const linha of indice[s.id] || []) {
            const n = nota(simplificar(`${linha[1]} ${linha[0]}`));
            if (n === 9) continue;
            // um só resultado por nome: o do século mais próximo do atual
            const longe = Math.abs(i - atual);
            const velho = vistos.get(linha[1]);
            if (!velho || longe < velho.longe) vistos.set(linha[1], { i, linha, n, longe });
          }
        });
        const jaTem = new Set(aqui.map((l) => l.lugar.rotulo));
        fora.push(...[...vistos.values()].filter((v) => !jaTem.has(v.linha[1])).sort((a, b) => a.n - b.n || a.longe - b.longe).slice(0, 12));
      }
      const s = SECULOS[atual];
      opcoes = [...(q ? aqui.slice(0, 40) : aqui), ...fora];
      marcada = -1;
      campo.removeAttribute("aria-activedescendant");
      const opcao = (o, texto, lado) => {
        const n = opcoes.indexOf(o);
        return h("div", { role: "option", id: `achado-${n}`, "aria-selected": "false", onclick: () => escolher(o) },
          h("span", null, texto), lado && h("small", null, lado));
      };
      const quando = noMapa(s);
      lista.replaceChildren(
        h("p", null, aqui.length ? (q ? `No ${quando}` : `Todos os nomes do ${quando}`) : `Nada com esse nome no ${quando}`),
        ...opcoes.filter((o) => o.lugar).map((o) => opcao(o, nomeDe(o.lugar), o.lugar.cheia && "ficha completa")),
        ...(fora.length ? [h("p", null, "Em outros séculos")] : []),
        ...fora.map((o) => opcao(o, o.linha[1], SECULOS[o.i].titulo)),
      );
      lista.scrollTop = 0;
      lista.hidden = false;
      campo.setAttribute("aria-expanded", "true");
    };
    campo.addEventListener("input", achar);
    campo.addEventListener("focus", achar);
    campo.addEventListener("blur", recolher);
    lista.addEventListener("pointerdown", (e) => e.preventDefault()); // não tira o foco do campo
    campo.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (lista.hidden) achar();
        const n = opcoes.length;
        if (n) marcar(e.key === "ArrowDown" ? (marcada + 1) % n : (marcada - 1 + n) % n);
      } else if (e.key === "Enter" && !lista.hidden && opcoes.length) {
        e.preventDefault();
        escolher(opcoes[Math.max(0, marcada)]);
      } else if (e.key === "Escape") {
        e.stopPropagation();
        if (campo.value) { campo.value = ""; achar(); }
        else campo.blur();
      }
    });
  }

  /* ───────── trocar de século ───────── */

  let atual = INICIAL, pedido = 0;

  function montarRegua() {
    $("seculos").append(...SECULOS.map((s, i) =>
      h("li", null, h("button", { type: "button", "aria-label": `${s.titulo}, ${s.ano}`, class: s.curto.length > 4 && "longo", onclick: () => mostrar(i) }, s.curto, h("small", null, s.pe)))));
  }
  function marcarRegua(suave = true) {
    const trilho = $("seculos");
    [...trilho.children].forEach((li, i) => {
      if (i === atual) li.firstChild.setAttribute("aria-current", "true");
      else li.firstChild.removeAttribute("aria-current");
    });
    const li = trilho.children[atual];
    trilho.scrollTo({
      left: li.offsetLeft - trilho.offsetLeft - (trilho.clientWidth - li.offsetWidth) / 2,
      behavior: suave && !calmo.matches ? "smooth" : "auto",
    });
    $("anterior").disabled = atual === 0;
    $("proximo").disabled = atual === SECULOS.length - 1;
    const s = SECULOS[atual];
    $("seculo").textContent = s.titulo;
    $("ano").textContent = s.ano;
  }
  const estado = (texto, erro) => {
    $("estado").hidden = !texto;
    $("estado-texto").textContent = texto || "";
    $("tentar").hidden = !erro;
  };
  const carregarDados = (id, progresso) =>
    Promise.all([
      buscar(`mapas/${id}.json`, progresso),
      // o mapa abre mesmo que o arquivo de fichas falhe
      atlas.comFicha.includes(id) ? buscar(`conteudo/${id}.json`).catch(() => null) : null,
    ]);

  const montados = new Map();
  async function mostrar(i, { manter = false } = {}) {
    if (!SECULOS[i]) return false;
    if (i === atual && mundo?.id === SECULOS[i].id) return true;
    const vez = ++pedido;
    const s = SECULOS[i];
    const antes = !$("ficha").hidden && escolhido;
    atual = i;
    marcarRegua();
    if (location.hash !== "#" + s.hash && (location.hash || i !== INICIAL)) location.hash = s.hash;
    const nome = noMapa(s);
    const aviso = setTimeout(() => vez === pedido && estado(`Abrindo o ${nome}…`), 150);
    try {
      const [topo, conteudo] = await carregarDados(s.id, (b) => {
        if (vez === pedido && !$("estado").hidden) estado(`Abrindo o ${nome}… ${Math.round(b / 1024)} KB`);
      });
      if (vez !== pedido) return false;
      mundo = montados.get(s.id) || montarSeculo(s.id, topo, conteudo);
      montados.delete(s.id);
      montados.set(s.id, mundo);
      if (montados.size > 5) montados.delete(montados.keys().next().value);
    } catch (e) {
      console.warn(e);
      if (vez === pedido) estado("Não deu para abrir este mapa. Confira a conexão.", true);
      return false;
    } finally {
      clearTimeout(aviso);
    }
    estado("");
    apontado = escolhido = null;
    $("resumo").textContent = mundo.conteudo?.resumo || "";
    $("aviso-mapa").textContent = mundo.conteudo?.aviso || "";
    $("aviso-mapa").hidden = !mundo.conteudo?.aviso;
    $("mais-resumo").hidden = !mundo.conteudo?.resumo;
    regravar();
    if (antes && !manter) {
      // a ficha aberta acompanha a mudança de século, se o lugar ainda existir
      const mesmo = (antes.nome || antes.ponto) && lugarDaLinha([antes.nome, antes.rotulo, antes.entrada?.ficha]);
      if (mesmo) abrir(mesmo, false);
      else fechar(false);
    }
    // adianta os séculos vizinhos
    setTimeout(() => {
      if (vez === pedido) for (const d of [1, -1]) if (SECULOS[i + d]) carregarDados(SECULOS[i + d].id).catch(() => {});
    }, 500);
    return true;
  }

  function ligarControles() {
    // com muitos séculos, a roda do mouse precisa rolar a régua de lado
    $("seculos").addEventListener("wheel", (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      $("seculos").scrollLeft += e.deltaMode ? e.deltaY * 30 : e.deltaY;
    }, { passive: false });
    $("anterior").onclick = () => mostrar(atual - 1);
    $("proximo").onclick = () => mostrar(atual + 1);
    $("aproximar").onclick = () => (calmo.matches ? selecao : selecao.transition().duration(250)).call(zoom.scaleBy, 1.7);
    $("afastar").onclick = () => (calmo.matches ? selecao : selecao.transition().duration(250)).call(zoom.scaleBy, 1 / 1.7);
    $("tudo").onclick = () => irPara(vistaDoTodo());
    $("mais-resumo").onclick = () => {
      const aberta = $("cartela").classList.toggle("aberta");
      $("mais-resumo").textContent = aberta ? "Recolher" : "Ler mais";
      $("mais-resumo").setAttribute("aria-expanded", aberta);
    };
    $("tentar").onclick = () => (projecao && atlas.pronto ? mostrar(atual) : comecar());
    addEventListener("hashchange", () => {
      const i = daHash();
      mostrar(i < 0 ? INICIAL : i);
    });
    addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.("input, textarea")) return;
      const acao = {
        ArrowLeft: () => mostrar(atual - 1),
        ArrowRight: () => mostrar(atual + 1),
        Home: () => e.target.closest?.(".regua") && mostrar(0),
        End: () => e.target.closest?.(".regua") && mostrar(SECULOS.length - 1),
        Escape: () => fechar(),
        "+": () => $("aproximar").click(),
        "=": () => $("aproximar").click(),
        "-": () => $("afastar").click(),
        0: () => $("tudo").click(),
      }[e.key];
      if (!acao) return;
      acao();
      if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        if (e.target.closest?.(".seculos")) $("seculos").children[atual].firstChild.focus({ preventScroll: true });
      }
    });
    const retingir = () => { escolherTinta(); figurinhas.clear(); regravar(); };
    noite.addEventListener("change", retingir);
    new MutationObserver(retingir).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    new ResizeObserver(() => { medir(); marcarRegua(false); }).observe($("prancha"));
    document.fonts?.addEventListener?.("loadingdone", () => { quebras.clear(); figurinhas.clear(); regravar(); });
  }

  async function comecar() {
    try {
      estado("Abrindo o atlas…");
      atlas = { ...(await buscar("mapas/atlas.json")), pronto: true };
      await Promise.race([
        document.fonts?.load?.("500 16px Alegreya").then(() => document.fonts.load("italic 16px Alegreya")).catch(() => {}),
        new Promise((r) => setTimeout(r, 1200)),
      ]);
    } catch (e) {
      console.warn(e);
      return estado("Não deu para abrir o atlas. Confira a conexão.", true);
    }
    await mostrar(atual);
    try {
      indice = await buscar("conteudo/indice.json");
      if (escolhido) abrir(escolhido, false);
    } catch (e) {
      console.warn(e); // só ficam de fora a busca em outros séculos e os botões antes/depois
    }
  }

  const deHash = daHash();
  if (deHash >= 0) atual = deHash;
  escolherTinta();
  montarRegua();
  marcarRegua(false);
  if (window.d3 && window.topojson) {
    prepararProjecao();
    prepararZoom();
    medir();
    ligarMapa();
    ligarFicha();
    ligarBusca();
    ligarControles();
    comecar();
  } else {
    estado("O desenho do mapa não carregou. Confira a conexão e abra o atlas de novo.");
  }
}
