#!/usr/bin/env node
// Monta a pasta site/ a partir de dados/bruto e conteudo.
//   node ferramentas/montar.mjs                tudo (mapas só quando o bruto mudou)
//   node ferramentas/montar.mjs --conteudo     só as fichas e o índice
//   node ferramentas/montar.mjs --forcar       refaz todos os mapas
// As bibliotecas (mapshaper, topojson, d3-geo) ficam numa pasta temporária,
// fora do projeto. Para usar outra: ATLAS_NPM=/caminho
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BRUTO = path.join(RAIZ, "dados/bruto");
const CONTEUDO = path.join(RAIZ, "conteudo");
const MAPAS = path.join(RAIZ, "site/mapas");
const FICHAS = path.join(RAIZ, "site/conteudo");
const IDS = [...Array.from({ length: 20 }, (_, i) => -2000 + i * 100), ...Array.from({ length: 20 }, (_, i) => (i + 1) * 100)].map(String);
const ALVO = 240_000; // bytes por mapa
const TONS = 8; // quantidade de aguadas em site/app.js
// No bruto de 2000 a Suíça inteira está com NAME vazio ("") e só uma lasca leva o nome.
const CORRECOES = { 2000: (nome) => (nome === "" ? "Switzerland" : nome) };
const forcar = process.argv.includes("--forcar");
const soConteudo = process.argv.includes("--conteudo");

for (const p of [MAPAS, FICHAS]) fs.mkdirSync(p, { recursive: true });
const kb = (n) => `${Math.round(n / 1024)} KB`;

function bibliotecas() {
  const pasta = process.env.ATLAS_NPM || path.join(os.tmpdir(), "atlas-mundo-npm");
  if (!fs.existsSync(path.join(pasta, "node_modules/mapshaper"))) {
    fs.mkdirSync(pasta, { recursive: true });
    console.log("instalando ferramentas em", pasta);
    execFileSync(
      "npm",
      ["i", "--prefix", pasta, "--no-audit", "--no-fund", "mapshaper@0.6", "topojson-client@3.1.0", "d3-geo@1"],
      { stdio: "inherit" },
    );
  }
  const req = createRequire(path.join(pasta, "x.js"));
  return { mapshaper: req("mapshaper"), topojson: req("topojson-client"), geo: carregarGeo(req) };
}
function carregarGeo(req) {
  try {
    return req("d3-geo");
  } catch {
    return req("d3");
  }
}

async function simplificar(mapshaper, entrada, pct) {
  const cmd =
    `-i mapa.json -filter-fields NAME ` +
    // o bruto às vezes repete a mesma área com e sem nome: a versão com nome vale
    `-filter !!NAME + name=com -filter !NAME name=sem target=mapa -erase com -merge-layers target=com,sem force ` +
    `-clean overlap-rule=min-area -dissolve NAME ` +
    `-simplify weighted keep-shapes ${pct}% -clean overlap-rule=min-area ` +
    `-o saida.json format=topojson quantization=30000`;
  const saida = await mapshaper.applyCommands(cmd, { "mapa.json": entrada });
  return JSON.parse(saida["saida.json"]);
}

// Um objeto "terras"; territórios sem nome viram peças separadas, para que o
// toque destaque só a região tocada. Lascas (sobras finas entre fronteiras que
// não casam no bruto) saem: no d3 podem virar do avesso e cobrir o globo.
const planar = (anel) => {
  let area = 0;
  let volta = 0;
  for (let i = 1; i < anel.length; i++) {
    const [[a, b], [c, d]] = [anel[i - 1], anel[i]];
    area += a * d - c * b;
    volta += Math.hypot(c - a, d - b);
  }
  return { area: Math.abs(area / 2), volta };
};
function arrumar(topo, { topojson, geo }) {
  const lasca = (arcs, semNome) => {
    const { coordinates } = topojson.feature(topo, { type: "Polygon", arcs }).geometry;
    const { area, volta } = planar(coordinates[0]);
    if (geo.geoArea({ type: "Polygon", coordinates }) > 2 * Math.PI && area < 1) return true;
    return semNome && area / (volta * volta) < 0.003;
  };
  const objeto = Object.values(topo.objects)[0];
  const geometries = [];
  for (const g of objeto.geometries) {
    if (!g.arcs) continue;
    const nome = g.properties?.NAME;
    const partes = (g.type === "Polygon" ? [g.arcs] : g.arcs).filter((p) => !lasca(p, !nome));
    if (!partes.length) continue;
    if (nome) geometries.push({ type: "MultiPolygon", arcs: partes, properties: { NAME: nome } });
    else for (const p of partes) geometries.push({ type: "Polygon", arcs: p });
  }
  return { ...topo, objects: { terras: { type: "GeometryCollection", geometries } } };
}

async function montarMapas() {
  const libs = bibliotecas();
  const { mapshaper, topojson, geo } = libs;
  const vizinhos = new Map(); // NAME -> Map(NAME -> peso)
  for (const id of IDS) {
    const origem = path.join(BRUTO, `${id}.json`);
    const destino = path.join(MAPAS, `${id}.json`);
    if (!fs.existsSync(origem)) {
      console.warn(`${id}: sem mapa bruto, pulado`);
      continue;
    }
    let topo;
    if (!forcar && fs.existsSync(destino) && fs.statSync(destino).mtimeMs > fs.statSync(origem).mtimeMs) {
      topo = JSON.parse(fs.readFileSync(destino, "utf8"));
    } else {
      const bruto = JSON.parse(fs.readFileSync(origem, "utf8"));
      if (CORRECOES[id]) for (const f of bruto.features) f.properties.NAME = CORRECOES[id](f.properties.NAME);
      const entrada = JSON.stringify(bruto);
      let [min, max] = [1, 100];
      for (let volta = 0; volta < 7; volta++) {
        const pct = (min + max) / 2;
        const t = arrumar(await simplificar(mapshaper, entrada, pct.toFixed(2)), libs);
        if (JSON.stringify(t).length > ALVO) max = pct;
        else [min, topo] = [pct, t];
      }
      topo ??= arrumar(await simplificar(mapshaper, entrada, min), libs);
      const nomes = new Set(
        bruto.features.filter((f) => f.geometry).map((f) => f.properties.NAME).filter(Boolean),
      );
      for (const g of topo.objects.terras.geometries) nomes.delete(g.properties?.NAME);
      if (nomes.size) console.warn(`${id}: nomes perdidos na simplificação:`, [...nomes]);
      // No d3 um anel ao contrário cobre o globo todo: a área denuncia.
      for (const f of topojson.feature(topo, topo.objects.terras).features) {
        const ps = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
        for (const [i, p] of ps.entries()) {
          const a = geo.geoArea({ type: "Polygon", coordinates: p });
          if (a > 2 * Math.PI) throw new Error(`${id}: polígono do avesso: ${f.properties?.NAME}, parte ${i}`);
        }
      }
      fs.writeFileSync(destino, JSON.stringify(topo));
      console.log(`${id}: mapa ${kb(fs.statSync(destino).size)}, ${min.toFixed(1)}% dos vértices`);
    }
    const gs = topo.objects.terras.geometries;
    topojson.neighbors(gs).forEach((lista, i) => {
      const a = gs[i].properties?.NAME;
      if (!a) return;
      if (!vizinhos.has(a)) vizinhos.set(a, new Map());
      for (const j of lista) {
        const b = gs[j].properties?.NAME;
        if (b && b !== a) vizinhos.get(a).set(b, (vizinhos.get(a).get(b) || 0) + 1);
      }
    });
  }
  return vizinhos;
}

// Uma cor por NAME, igual em todos os séculos, diferente da dos vizinhos.
function colorir(vizinhos) {
  const cor = {};
  const uso = Array(TONS).fill(0);
  const nomes = [...vizinhos.keys()].sort(
    (a, b) => vizinhos.get(b).size - vizinhos.get(a).size || (a < b ? -1 : 1),
  );
  const escolher = (n) => {
    const custo = uso.map((u) => u / 1000);
    for (const [v, peso] of vizinhos.get(n)) if (v in cor) custo[cor[v]] += peso;
    return custo.indexOf(Math.min(...custo));
  };
  for (const n of nomes) uso[(cor[n] = escolher(n))]++;
  for (let volta = 0; volta < 30; volta++)
    for (const n of nomes) {
      uso[cor[n]]--;
      delete cor[n];
      uso[(cor[n] = escolher(n))]++;
    }
  let conflitos = 0;
  for (const [n, vs] of vizinhos) for (const v of vs.keys()) if (n < v && cor[n] === cor[v]) conflitos++;
  console.log(`cores: ${nomes.length} nomes, ${conflitos} pares vizinhos com a mesma cor`);
  return cor;
}

function montarConteudo() {
  const indice = {};
  for (const id of IDS) {
    const origem = path.join(CONTEUDO, `${id}.json`);
    const destino = path.join(FICHAS, `${id}.json`);
    let c;
    try {
      c = JSON.parse(fs.readFileSync(origem, "utf8"));
    } catch (e) {
      if (e.code !== "ENOENT") console.warn(`${id}: conteúdo ilegível, pulado (${e.message})`);
      fs.rmSync(destino, { force: true });
      continue;
    }
    const ajuste = path.join(RAIZ, `dados/ajustes/${id}.json`);
    if (fs.existsSync(ajuste)) {
      const a = JSON.parse(fs.readFileSync(ajuste, "utf8"));
      c.aviso = `Não há mapa-base para ${-id} a.C. Estes contornos foram adaptados do mapa de ${-a.base} a.C. e são mais incertos que os demais.`;
    }
    fs.writeFileSync(destino, JSON.stringify(c));
    // [NAME ou "", nome em português, slug da ficha ou 0]
    indice[id] = [
      ...Object.entries(c.nomes || {}).map(([n, v]) => [n, v.pt || n, v.ficha || 0]),
      ...(c.pontos || []).map((p) => ["", p.pt, p.ficha || 0]),
    ];
  }
  fs.writeFileSync(path.join(FICHAS, "indice.json"), JSON.stringify(indice));
  const com = Object.keys(indice);
  console.log(`conteúdo: ${com.length} de ${IDS.length} séculos`);
  const falta = IDS.filter((i) => !com.includes(i));
  if (falta.length) console.log("  sem fichas ainda:", falta.join(", "));
  return com;
}

const arqAtlas = path.join(MAPAS, "atlas.json");
let cores;
if (soConteudo && fs.existsSync(arqAtlas)) cores = JSON.parse(fs.readFileSync(arqAtlas, "utf8")).cores;
else cores = colorir(await montarMapas());
const comFicha = montarConteudo();
fs.writeFileSync(arqAtlas, JSON.stringify({ comFicha, cores }));

let total = 0;
const somar = (p) => {
  for (const e of fs.readdirSync(p, { withFileTypes: true })) {
    const f = path.join(p, e.name);
    if (e.isDirectory()) somar(f);
    else total += fs.statSync(f).size;
  }
};
somar(path.join(RAIZ, "site"));
console.log(`site/: ${kb(total)}`);
