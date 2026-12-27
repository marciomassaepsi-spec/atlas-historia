import json,math,collections,glob,os
def ar(r):
  s=0
  for p,q in zip(r,r[1:]): s+=math.radians(q[0]-p[0])*(2+math.sin(math.radians(p[1]))+math.sin(math.radians(q[1])))
  return abs(s*6371**2/2)/1e6
for f in glob.glob('dados/bruto/*.json'):
  A=collections.Counter();big={};meta={}
  for x in json.load(open(f))['features']:
    g=x['geometry'];p=x['properties'];n=p.get('NAME')
    if not g or not g.get('coordinates'): continue
    for q in (g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]):
      if not q: continue
      a=ar(q[0]);A[n]+=a
      if a>=big.get(n,(-1,))[0]:
        xs=[c[0] for c in q[0]];ys=[c[1] for c in q[0]];big[n]=(a,(min(ys)+max(ys))/2,(min(xs)+max(xs))/2)
    meta[n]=(p.get('SUBJECTO'),p.get('PARTOF'))
  out=['NAME (JSON exato)\tarea_Mkm2\tlat\tlon\tSUBJECTO\tPARTOF']
  for n,a in A.most_common(): out.append(f'{json.dumps(n,ensure_ascii=False)}\t{a:.3f}\t{big[n][1]:.0f}\t{big[n][2]:.0f}\t{meta[n][0]}\t{meta[n][1]}')
  open('dados/territorios/'+os.path.basename(f)[:-5]+'.tsv','w').write('\n'.join(out))
