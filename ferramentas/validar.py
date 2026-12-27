"""uso: python3 ferramentas/validar.py <id> [<id>...]"""
import json,sys
bad=0
for i in sys.argv[1:]:
  E=[]
  try: c=json.load(open(f'conteudo/{i}.json'))
  except Exception as e: print(i,'ERRO',e);bad=1;continue
  names={x['properties'].get('NAME') for x in json.load(open(f'dados/bruto/{i}.json'))['features'] if x['geometry']}-{None}
  N=c.get('nomes',{});F=c.get('fichas',{});C=c.get('curtas',{})
  if str(c.get('id'))!=i:E.append('id')
  if not c.get('resumo'):E.append('sem resumo')
  for n in names-set(N):E.append(f'nome sem entrada: {n!r}')
  for n in set(N)-names:E.append(f'nome inexistente no mapa: {n!r}')
  used=set()
  for n,v in list(N.items())+[(p.get('pt'),p) for p in c.get('pontos',[])]:
    if not v.get('pt'):E.append(f'{n!r} sem pt')
    k=[x for x in('ficha','curta') if v.get(x)]
    if len(k)!=1:E.append(f'{n!r}: exatamente um de ficha/curta')
    else:
      used.add((k[0],v[k[0]]))
      if v[k[0]] not in (F if k[0]=='ficha' else C):E.append(f'{n!r}: chave ausente {v[k[0]]}')
  for p in c.get('pontos',[]):
    if not(-90<=p.get('lat',999)<=90 and -180<=p.get('lon',999)<=180):E.append(f'ponto invalido {p}')
  def src(k,v,m):
    s=v.get('fontes',[])
    if len(s)<m:E.append(f'{k}: menos de {m} fontes')
    for f in s:
      if not f.get('titulo') or not str(f.get('url','')).startswith('http'):E.append(f'{k}: fonte invalida')
  B={'arq','txt','ambos'}
  for k,v in F.items():
    if ('ficha',k) not in used:E.append(f'ficha sem uso {k}')
    for q in('titulo','periodo','resumo','governo','economia','fronteira','confianca_motivo'):
      if not v.get(q):E.append(f'{k}: falta {q}')
    if v.get('confianca') not in('alta','media','baixa'):E.append(f'{k}: confianca')
    for q,m in(('povos',1),('costumes',3)):
      if len(v.get(q,[]))<m or any(not x.get('texto') or x.get('base') not in B for x in v.get(q,[])):E.append(f'{k}: {q}')
    if not v.get('evidencias') or any(not x.get('achado') or not x.get('mostra') for x in v['evidencias']):E.append(f'{k}: evidencias')
    src(k,v,2)
  for k,v in C.items():
    if ('curta',k) not in used:E.append(f'curta sem uso {k}')
    if not v.get('texto') or v.get('base') not in B:E.append(f'{k}: texto/base')
    src(k,v,1)
  if not 10<=len(F)<=16:E.append(f'{len(F)} fichas (esperado 10 a 16)')
  print(i,'OK' if not E else f'{len(E)} ERROS',f'fichas={len(F)} curtas={len(C)} nomes={len(N)} pontos={len(c.get("pontos",[]))}');[print('  -',e) for e in E[:40]]
  bad|=bool(E)
sys.exit(bad)
