# Atlas do mundo, 300 a.C. ao século XX
Web app em português do Brasil: 23 mapas (ids -300,-200,-100,100,200...2000). Id negativo = a.C. Cada id positivo é o último ano do século (100 = século I, 2000 = século XX); 300 a.C. = século III a.C.
Público: curiosos. Linguagem simples, calorosa, sem jargão não explicado. Planeta inteiro, não só a Europa.
Base dos mapas: aourednik/historical-basemaps (GPL-3.0), rascunho aproximado e COM ERROS.

## Regra de evidência (pedido do usuário)
Arqueologia primeiro; textos da época são aceitos, mas sempre marcados. Todo item leva `base`:
- "arq": achado material (sítio, inscrição, moeda, objeto, DNA, datação)
- "txt": só fonte escrita (crônica, historiador antigo, tradição escrita)
- "ambos": os dois confirmam
Nada de lenda como fato, nem de achado inventado. Na dúvida, omita ou diga que não se sabe. Para séculos recentes, documentos originais, censos e fotografias são "txt" ("ambos" se houver vestígio material).

## conteudo/<id>.json
{ "id":"-300",
  "resumo":"2 a 3 frases sobre o mundo neste século",
  "nomes": { "<NAME exato do mapa>": {"pt":"nome em português","ficha":"slug"} ou {"pt":"...","curta":"slug"}, opcional "nota":"aviso curto quando o mapa base usa nome errado/anacrônico ou fronteira duvidosa" },
  "pontos": [ {"pt":"Nok","lat":9.5,"lon":8.0,"ficha":"nok"} ],   // culturas/cidades importantes que o mapa base omite; 0 a 6
  "fichas": { "slug": {
     "titulo":"Império Máuria", "periodo":"c. 322–185 a.C.",
     "resumo":"2 a 3 frases",
     "povos":[{"texto":"quem vivia ali, línguas, grupos","base":"ambos"}],
     "costumes":[{"texto":"...","base":"arq"}],       // 3 a 5: comida, casa, roupa, família, ritos, morte, festas
     "governo":"1 a 2 frases", "economia":"1 a 2 frases",
     "evidencias":[{"achado":"Pilares de Ashoka","mostra":"o que ele confirma"}],   // 2 a 3, reais e nomeados
     "fronteira":"1 frase: quão certa é a fronteira e por quê",
     "confianca":"alta|media|baixa", "confianca_motivo":"1 frase",
     "fontes":[{"titulo":"...","url":"https://..."}] } },   // 2 ou mais
  "curtas": { "slug": {"texto":"2 a 3 frases sobre povo/região e costumes NAQUELE século","base":"arq","fontes":[{"titulo":"","url":""}]} } }
- 11 a 14 fichas por século, distribuídas pelos continentes (sempre África, Américas, Ásia; Oceania quando houver boa evidência). Vários NAMEs podem apontar para a mesma ficha ou curta. Todo NAME precisa de entrada; agrupe povos aparentados ou vizinhos em uma curta que sirva de verdade a todos eles.
- O texto fala do século do mapa, não da história toda. O mesmo Estado em séculos diferentes recebe textos diferentes.
- `pt` traduz de verdade ("Seleucid Kingdom" → "Reino Selêucida").
- Texto puro, sem HTML/markdown, sem travessão longo.
- Validação: `python3 ferramentas/validar.py <id>`

## Ampliação: 2000 a.C. a 400 a.C. (ids -2000 a -400)
- A base tem mapa para -2000, -1500, -1000, -700, -500, -400 (já em dados/bruto). Os outros 11 (-1900 -1800 -1700 -1600 -1400 -1300 -1200 -1100 -900 -800 -600) são derivados: escreva dados/ajustes/<id>.json (formato no topo de ferramentas/derivar.mjs), rode `node ferramentas/derivar.mjs <id>` e depois `python3 ferramentas/listar.py`.
- Parta da data-base mais próxima. Ajuste só o que a pesquisa sustenta (Estado que ainda não existia ou já tinha caído, expansão bem documentada). Desenhos simples, de 6 a 20 vértices, prudentes. Nas datas com mapa também é permitido um ajuste (base = a própria data não é permitida: não sobrescreva o bruto original).
- O site mostra sozinho um aviso de contorno adaptado. Não repita isso no texto.
- Grécia reforçada: em cada século inclua fichas e pontos sobre o mundo egeu daquela época (palácios minoicos, Micenas, colapso do fim do Bronze, Idade do Ferro, pólis, colônias, Atenas, Esparta etc.), com pelo menos 1 ficha egeia/grega por século e pontos para sítios (Cnossos, Micenas, Lefkandi...). Máximo de 8 pontos.
- Fichas: 10 a 14 por século. NAMEs podem ser criados em português ou inglês nos desenhos; `pt` sempre em português.
