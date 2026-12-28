#!/usr/bin/env node
// Gera dados/bruto/<id>.json para datas sem mapa na base, a partir de dados/ajustes/<id>.json.
//   node ferramentas/derivar.mjs -1900 -1800
// Ajuste: { "base": "-2000", "motivo": "o que mudou, em uma frase",
//   "renomear": {"NAME antigo": "NAME novo"}, "remover": ["NAME"],   // removido vira área sem nome
//   "desenhar": [{"NAME": "...", "aneis": [[[lon,lat], ...]]}] }     // recortado à terra; desenhos posteriores valem sobre os anteriores
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pasta = process.env.ATLAS_NPM || path.join(os.tmpdir(), "atlas-mundo-npm");
if (!fs.existsSync(path.join(pasta, "node_modules/mapshaper")))
  execFileSync("npm", ["i", "--prefix", pasta, "--no-audit", "--no-fund", "mapshaper@0.6", "topojson-client@3.1.0", "d3-geo@1"], { stdio: "inherit" });
const mapshaper = createRequire(path.join(pasta, "x.js"))("mapshaper");
const rodar = async (cmd, arquivos) => JSON.parse((await mapshaper.applyCommands(cmd, arquivos))["s.json"]);

// d3 e a base usam anel externo no sentido horário.
const horario = (anel) => {
  const a = [...anel];
  if (String(a[0]) !== String(a.at(-1))) a.push(a[0]);
  let s = 0;
  for (let i = 1; i < a.length; i++) s += (a[i][0] - a[i - 1][0]) * (a[i][1] + a[i - 1][1]);
  return s > 0 ? a : a.reverse();
};

for (const id of process.argv.slice(2)) {
  const aj = JSON.parse(fs.readFileSync(path.join(RAIZ, `dados/ajustes/${id}.json`), "utf8"));
  const base = JSON.parse(fs.readFileSync(path.join(RAIZ, `dados/bruto/${aj.base}.json`), "utf8"));
  const nomes = new Set(base.features.map((f) => f.properties.NAME));
  for (const n of [...Object.keys(aj.renomear || {}), ...(aj.remover || [])])
    if (!nomes.has(n)) throw new Error(`${id}: nome inexistente na base: ${n}`);
  let feicoes = base.features
    .filter((f) => f.geometry)
    .map((f) => {
      const n = f.properties.NAME;
      const novo = (aj.remover || []).includes(n) ? null : (aj.renomear?.[n] ?? n);
      return { type: "Feature", properties: { NAME: novo }, geometry: f.geometry };
    });
  const terra = JSON.stringify({ type: "FeatureCollection", features: feicoes });
  for (const d of aj.desenhar || []) {
    const desenho = {
      type: "FeatureCollection",
      features: d.aneis.map((a) => ({ type: "Feature", properties: { NAME: d.NAME }, geometry: { type: "Polygon", coordinates: [horario(a)] } })),
    };
    const recorte = await rodar("-i d.json -clip t.json -o s.json format=geojson gj2008", { "d.json": desenho, "t.json": terra });
    const novas = (recorte.features || []).filter((f) => f.geometry);
    if (!novas.length) throw new Error(`${id}: desenho de ${d.NAME} não toca terra`);
    const resto = await rodar("-i a.json -erase d.json -o s.json format=geojson gj2008", {
      "a.json": { type: "FeatureCollection", features: feicoes }, "d.json": desenho,
    });
    feicoes = [...resto.features.filter((f) => f.geometry), ...novas];
  }
  fs.writeFileSync(path.join(RAIZ, `dados/bruto/${id}.json`), JSON.stringify({ type: "FeatureCollection", features: feicoes }));
  console.log(`${id}: ${feicoes.length} feições a partir de ${aj.base}`);
}
