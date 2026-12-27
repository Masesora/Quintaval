"""
Directorio Quintaval · empresas de la Comunitat Valenciana desde OpenStreetMap (Overpass).

Uso (en una sesión con overpass-api.de permitido):
  python3 scripts/gen_osm_cv.py descargar --zona marina-baixa      # o --zona cv
  python3 scripts/gen_osm_cv.py sql --salida supabase/migrations/0018_osm_marina_baixa.sql

- Descarga por municipio (relación administrativa admin_level=8 dentro de la Comunitat) los
  negocios con nombre de los sectores de SECTORES, con el municipio tomado de la consulta.
- Excluye nombres que parecen de persona física, cadenas sin sede propia (se dejan las ya cargadas)
  y duplicados (mismo nombre normalizado en el mismo municipio, o ya existente en app.companies).
- tax_id = OSM:<tipo><id>. Sector ISIC por letra: I hostelería, S servicios personales,
  M profesionales, G comercio, Q sanidad, C industria/talleres.
- Dominio web solo si comparte una palabra de 4+ letras con el nombre.
- Genera el SQL en partes (≈25 KB) para aplicarlas una a una como en 0017a–f.
Licencia de los datos: ODbL (© colaboradores de OpenStreetMap). Hay que citarlo en el aviso legal.
"""
import json, re, sys, time, unicodedata, urllib.parse, urllib.request, collections, argparse, os

OVERPASS = "https://overpass-api.de/api/interpreter"
SECTORES = {
    # etiqueta OSM -> letra ISIC
    'amenity=restaurant': 'I', 'amenity=cafe': 'I', 'amenity=bar': 'I', 'amenity=pub': 'I', 'amenity=fast_food': 'I',
    'shop=hairdresser': 'S', 'shop=beauty': 'S', 'amenity=car_wash': 'S',
    'office=accountant': 'M', 'office=lawyer': 'M', 'office=tax_advisor': 'M', 'office=consulting': 'M', 'office=architect': 'M',
    'amenity=clinic': 'Q', 'amenity=dentist': 'Q', 'healthcare=physiotherapist': 'Q', 'amenity=veterinary': 'M',
    'shop=car_repair': 'G', 'shop=supermarket': 'G', 'shop=bakery': 'G', 'shop=butcher': 'G', 'shop=clothes': 'G',
    'shop=hardware': 'G', 'shop=optician': 'G', 'amenity=pharmacy': 'G',
    'craft=carpenter': 'C', 'craft=electrician': 'F', 'craft=plumber': 'F',
}
ZONAS = {
    'marina-baixa': ['Benidorm', 'Altea', "l'Alfàs del Pi", 'La Nucia', 'La Vila Joiosa', 'Finestrat', 'Polop',
                     'Callosa d\'en Sarrià', 'Relleu', 'Orxeta', 'Sella', 'Tàrbena', 'Bolulla', 'Guadalest',
                     'Benimantell', 'Confrides', 'Beniardà', 'Benifato'],
}
GN = set(open(os.path.join(os.path.dirname(__file__), 'given_names_es.txt')).read().split()) if os.path.exists(os.path.join(os.path.dirname(__file__), 'given_names_es.txt')) else set()

def strip(s): return unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode()
def norm(s): return re.sub(r'[^a-z0-9]+', ' ', strip(s).lower()).strip()

def overpass(q):
    data = urllib.parse.urlencode({'data': q}).encode()
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(OVERPASS, data=data), timeout=180) as r:
                return json.load(r)
        except Exception as e:
            print('reintento', i + 1, e, file=sys.stderr); time.sleep(20 * (i + 1))
    raise SystemExit('Overpass no responde')

def descargar(zona, out):
    if zona == 'cv':
        q = ('[out:json][timeout:170];area["ISO3166-2"="ES-VC"]->.cv;'
             'rel(area.cv)["boundary"="administrative"]["admin_level"="8"];out tags;')
        munis = [e['tags'].get('name') for e in overpass(q)['elements'] if e['tags'].get('name')]
    else:
        munis = ZONAS[zona]
    filtros = ''.join(f'nwr(area.m)["{k}"="{v}"]["name"];' for k, v in (t.split('=') for t in SECTORES))
    res = []
    for m in munis:
        q = (f'[out:json][timeout:170];area["ISO3166-2"="ES-VC"]->.cv;'
             f'rel(area.cv)["boundary"="administrative"]["admin_level"="8"]["name"="{m}"];map_to_area->.m;'
             f'({filtros});out center tags;')
        els = overpass(q)['elements']
        for e in els: e['_muni'] = m
        res += els
        print(m, len(els), file=sys.stderr); time.sleep(3)
    json.dump(res, open(out, 'w'), ensure_ascii=False)
    print('total', len(res), file=sys.stderr)

def es_persona(name):
    toks = strip(name).upper().split()
    return bool(GN) and 2 <= len(toks) <= 3 and toks[0] in GN and all(len(t) >= 4 and t not in GN for t in toks[1:])

def sector(tags):
    for t, letra in SECTORES.items():
        k, v = t.split('=')
        if tags.get(k) == v: return letra
    return None

def sql(entrada, salida, existentes=None):
    els = json.load(open(entrada))
    seen = set(); rows = []
    ex = set(norm(x) for x in open(existentes).read().splitlines()) if existentes else set()
    for e in els:
        tg = e.get('tags', {}); name = re.sub(r'\s+', ' ', tg.get('name', '')).strip()
        if len(name) < 3 or es_persona(name) or tg.get('brand') and norm(tg['brand']) in ex: continue
        key = (norm(name), e['_muni'])
        if key in seen or norm(name) in ex: continue
        seen.add(key)
        web = (tg.get('website') or tg.get('contact:website') or '').lower()
        dom = re.sub(r'^https?://', '', web).split('/')[0].removeprefix('www.') or None
        if dom:
            label = re.sub(r'[^a-z0-9]', '', dom.rsplit('.', 1)[0])
            if not any(t in label for t in norm(name).split() if len(t) >= 4): dom = None
        rows.append((f"OSM:{e['type'][0]}{e['id']}", name, sector(tg) or 'G', e['_muni'], dom))
    print('filas', len(rows), file=sys.stderr)
    q = lambda s: 'NULL' if s is None else "'" + s.replace("'", "''") + "'"
    vals = [f"({q(t)},{q(n)},{q(s)},{q(m)},{q(d)})" for t, n, s, m, d in rows]
    with open(salida, 'w') as f:
        f.write("-- Directorio Quintaval desde OpenStreetMap (ODbL, © colaboradores de OpenStreetMap)\n"
                "create table if not exists private.stage_osm(t text primary key, n text, s text, mu text, dom text);\n")
        for i in range(0, len(vals), 350):
            f.write(f"-- parte {i // 350 + 1}\ninsert into private.stage_osm values\n" + ",\n".join(vals[i:i + 350]) + "\non conflict do nothing;\n")
        f.write("""-- alta (comarca y provincia: copiar de una empresa del mismo municipio ya cargada desde la GVA)
insert into app.companies(country_iso2, tax_id, legal_name, display_name, sector_code, slug, municipality, comarca, province)
select 'ES', s.t, s.n, s.n, s.s,
  'es-'||trim(both '-' from regexp_replace(lower(translate(s.n,'áàâäãåéèêëíìîïóòôöõúùûüñçÁÀÂÄÃÅÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑÇ','aaaaaaeeeeiiiiooooouuuuncaaaaaaeeeeiiiiooooouuuunc')),'[^a-z0-9]+','-','g'))||'-'||substr(md5(s.t),1,4),
  s.mu, g.comarca, g.province
from private.stage_osm s
left join lateral (select comarca, province from app.companies c where c.municipality = s.mu and c.comarca is not null limit 1) g on true
on conflict do nothing;
insert into private.company_identifiers(country_iso2, kind, value, company_id, verified)
select 'ES', 'ALIAS', app.normalize_employer(s.n), c.id, false from private.stage_osm s join app.companies c on c.tax_id = s.t
where length(app.normalize_employer(s.n)) >= 3 on conflict do nothing;
insert into private.company_identifiers(country_iso2, kind, value, company_id, verified)
select 'ES', 'DOMAIN', s.dom, c.id, false from private.stage_osm s join app.companies c on c.tax_id = s.t
where s.dom is not null on conflict do nothing;
drop table private.stage_osm;
""")

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); sub = ap.add_subparsers(dest='cmd')
    d = sub.add_parser('descargar'); d.add_argument('--zona', default='marina-baixa'); d.add_argument('--salida', default='/tmp/osm.json')
    s = sub.add_parser('sql'); s.add_argument('--entrada', default='/tmp/osm.json'); s.add_argument('--salida', required=True); s.add_argument('--existentes')
    a = ap.parse_args()
    if a.cmd == 'descargar': descargar(a.zona, a.salida)
    elif a.cmd == 'sql': sql(a.entrada, a.salida, a.existentes)
    else: ap.print_help()
