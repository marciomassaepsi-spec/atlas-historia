# Atlas do mundo

Mapa interativo do mundo em 40 momentos, de 2000 a.C. ao século XX, com informações sobre povos e costumes.

**No ar:** https://marciomassaepsi-spec.github.io/atlas-historia/

## Aviso sobre o conteúdo
Os textos foram pesquisados e redigidos com inteligência artificial, sem revisão de um historiador. Confira as fontes de cada ficha. As fronteiras são aproximadas e o mapa de base tem erros.

## Estrutura
- `site/`: o site pronto (publicado no branch `gh-pages`)
- `conteudo/`: textos de cada século
- `dados/`: mapas originais
- `ferramentas/`: montagem e validação
- `ESPEC.md`: formato dos textos e regra de evidência

## Como atualizar
    node ferramentas/montar.mjs
    python3 ferramentas/validar.py 200
    python3 -m http.server -d site

## Créditos e licença
Contornos de [historical-basemaps](https://github.com/aourednik/historical-basemaps), de André Ourednik. Os mapas foram simplificados e os nomes traduzidos. Distribuído sob a licença GPL-3.0 (ver `LICENSE`).
