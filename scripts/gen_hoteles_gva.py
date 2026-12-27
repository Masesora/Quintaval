import csv, re, sys, unicodedata, collections
src, out = sys.argv[1], sys.argv[2]
GN = set("ADRIAN,AGUSTIN,AINHOA,ALBA,ALBERTO,ALEJANDRA,ALEJANDRO,ALFONSO,ALFREDO,ALICIA,ALVARO,AMPARO,ANA,ANDREA,ANDRES,ANGEL,ANGELA,ANGELES,ANTONIA,ANTONIO,ARTURO,BEATRIZ,BEGONA,BLANCA,CARLOS,CARMEN,CAROLINA,CELIA,CONCEPCION,CONCHA,CRISTIAN,CRISTINA,DANIEL,DAVID,DIEGO,DOLORES,EDUARDO,ELENA,ELISA,EMILIO,ENCARNACION,ENRIQUE,ESTHER,EVA,FATIMA,FELIPE,FERNANDO,FRANCISCA,FRANCISCO,GABRIEL,GLORIA,GONZALO,GREGORIO,GUILLERMO,HUGO,IGNACIO,INES,INMACULADA,IRENE,ISAAC,ISABEL,ISMAEL,IVAN,JAIME,JAVIER,JESUS,JOAQUIN,JORDI,JORGE,JOSE,JOSEFA,JUAN,JUANA,JULIA,JULIAN,JULIO,LAURA,LEONOR,LIDIA,LORENA,LORENZO,LOURDES,LUCIA,LUIS,LUISA,MANOLI,MANOLO,MANUEL,MANUELA,MARC,MARCOS,MARGARITA,MARIA,MARIANO,MARINA,MARIO,MARISA,MARTA,MARTIN,MERCEDES,MIGUEL,MIRIAM,MONICA,MONTSERRAT,NATALIA,NEREA,NICOLAS,NOELIA,NURIA,OLGA,OSCAR,PABLO,PACO,PALOMA,PATRICIA,PAULA,PEDRO,PEPE,PILAR,RAFAEL,RAMON,RAQUEL,RICARDO,ROBERTO,ROCIO,RODRIGO,ROSA,ROSARIO,RUBEN,SALVADOR,SAMUEL,SANDRA,SANTIAGO,SARA,SERGIO,SILVIA,SOFIA,SONIA,SUSANA,TERESA,TOMAS,VERONICA,VICENTE,VICTOR,VICTORIA,XAVIER,YOLANDA".split(","))
GENERIC = set("gmail.com,googlemail.com,hotmail.com,hotmail.es,outlook.com,outlook.es,live.com,msn.com,yahoo.com,yahoo.es,icloud.com,me.com,aol.com,proton.me,protonmail.com,gmx.com,gmx.es,telefonica.net,movistar.es,google.com,google.es,goo.gl,linkedin.com,infojobs.net,indeed.com,indeed.es,glassdoor.com,glassdoor.es,facebook.com,instagram.com,x.com,twitter.com,tiktok.com,youtube.com,wikipedia.org,wixsite.com,blogspot.com,wordpress.com,business.site,linktr.ee,booking.com,tripadvisor.com,tripadvisor.es,expedia.com,airbnb.com,airbnb.es,hotels.com,trivago.es,turisme.gva.es,comunitatvalenciana.com".split(","))
EXISTING = set("es-mercadona,es-lidl,es-el-corte-ingles,es-eroski,es-consum,es-alcampo,es-ahorramas,es-gadisa,es-bon-preu,es-leroy-merlin,es-decathlon,es-nh-hotel-group,es-barcelo,es-eurostars,es-food-delivery-brands,es-ntt-data,es-capgemini,es-sopra-steria,es-konecta,es-atento,es-eulen,es-clece,es-ilunion,es-securitas,es-ohla,es-www-asiagardens-es-24f362,es-rh-hoteles-64cd9f,es-masesora-7582d2,es-inditex,es-banco-santander,es-iberdrola,es-bbva,es-caixabank,es-aena,es-endesa,es-amadeus,es-naturgy,es-iag,es-acs,es-telefonica,es-repsol,es-cellnex,es-banco-sabadell,es-mapfre,es-bankinter,es-acciona,es-redeia,es-indra,es-unicaja,es-catalana-occidente,es-fcc,es-fluidra,es-logista,es-enagas,es-cie-automotive,es-rovi,es-sacyr,es-acerinox,es-ebro-foods,es-almirall,es-puig,es-elecnor,es-viscofan,es-tecnicas-reunidas,es-caf,es-dia,es-gestamp,es-melia-hotels-international,es-prosegur,es-linea-directa,es-atresmedia,es-cirsa,es-grupo-pg-9e20f9".split(","))
def strip(s): return unicodedata.normalize("NFD", s).encode("ascii","ignore").decode()
def slugify(s): return re.sub(r"-+","-",re.sub(r"[^a-z0-9]+","-",strip(s).lower())).strip("-")
SMALL = {"de","del","la","las","los","el","y","i","en","al","a","l","d"}
def title(s):
    s = re.sub(r"\s+"," ",s.strip())
    words = s.lower().split(" ")
    res=[]
    for i,w in enumerate(words):
        if w == "i" and i == len(words)-1 and i > 0: res.append("I"); continue
        if i>0 and w in SMALL: res.append(w); continue
        if re.fullmatch(r"[ivx]+", w) and i>0: res.append(w.upper()); continue
        # handle apostrophes l'alfàs
        if "'" in w:
            parts = w.split("'")
            res.append("'".join(p if (p in ("l","d") or (j>0 and p in ("s",""))) else p[:1].upper()+p[1:] for j,p in enumerate(parts)))
        else:
            res.append(w[:1].upper()+w[1:])
    out=" ".join(res)
    return re.sub(r"\b(Sl|Sa|Slu|Sau)\b", lambda m:m.group(1).upper(), out)
MUNI_FIX = {"LA VILA JOIOSA/VILLAJOYOSA":"La Vila Joiosa","ALACANT/ALICANTE":"Alicante","VALÈNCIA":"València","CASTELLÓ DE LA PLANA":"Castelló de la Plana","ELX/ELCHE":"Elche"}
def muni(m): return MUNI_FIX.get(m, title(m.split("/")[0]))
TYPE = {"HOTEL":"Hotel","HOSTAL":"Hostal","PENSIÓN":"Pensión"}
rows = list(csv.DictReader(open(src, encoding="latin1"), delimiter=";"))
alta = [r for r in rows if r["Estado"].strip()=="ALTA" and r["Nombre"].strip()]
skipped_person=[]; recs=[]
for r in alta:
    name = re.sub(r"\s+"," ",r["Nombre"].strip())
    m_inv = re.match(r"^(.*),\s*(EL|LA|LOS|LAS|ELS|LES|L'|THE)$", name, re.I)
    if m_inv: name = f"{m_inv.group(2)} {m_inv.group(1)}".replace("' ", "'")
    toks = strip(name).upper().replace(",", " ").split()
    words_ok = re.fullmatch(r"[A-Z ]+", " ".join(toks)) is not None
    COMMERCE = {"HOTEL","HOSTAL","PENSION","APARTHOTEL","RESIDENCIA","CASA","VILLA","ROOMS","RESORT","BIKES","PLAYA","SUITES","HOUSE","INN","MAR","SOL","PARK","SPA","CENTER","CENTRO","BEACH","GARDEN","PALACE","PLAZA","BENIDORM","ALTEA","VALENCIA","ALICANTE"}
    STOP = {"DE","DEL","LA","LAS","LOS","EL","Y","I","II","III","IV","V","VI","VII","VIII","IX","X"}
    rest = toks[1:]
    if words_ok and 2 <= len(toks) <= 3 and toks[0] in GN and rest and all(len(t) >= 4 and t not in GN and t not in STOP and t not in COMMERCE for t in rest):
        skipped_person.append(name); continue
    grp = r["Grupo"].strip()
    disp = title(name)
    t = TYPE.get(grp, "")
    if t and not re.search(r"\b(hotel|hostal|pensi[oó]n|aparthotel|hostería|posada|albergue|resort)\b", disp, re.I):
        disp = f"{t} {disp}"
    m = muni(r["Municipio"].strip())
    web = r["Web"].strip().lower()
    dom = None
    if web:
        d = re.sub(r"^https?://","",web).split("/")[0].split("?")[0].strip().strip(".")
        d = re.sub(r"^www\d?\.","",d)
        if re.fullmatch(r"[a-z0-9.-]+\.[a-z]{2,}", d) and d not in GENERIC and not any(d.endswith("."+g) for g in GENERIC):
            dom = d
    if dom:
        label = re.sub(r"[^a-z0-9]","", dom.rsplit(".",1)[0].split(".")[-1])
        ntoks = [t for t in re.split(r"[^a-z0-9]+", strip(name).lower()) if len(t) >= 4 and t not in ("hotel","hostal","pension","benidorm","alicante","valencia","playa","boutique","suites","rooms","resort","spa")]
        if not any(t in label for t in ntoks): dom = None
    recs.append(dict(sig=re.sub(r"[^A-Z0-9]","",r["Signatura"].upper()), legal=name, disp=disp, muni=m,
        comarca=title(r["Comarca"].strip()), prov=title(r["Provincia"].strip()), dom=dom))
# nombres repetidos: añadir el municipio
cnt = collections.Counter(strip(x["disp"]).lower() for x in recs)
for x in recs:
    if cnt[strip(x["disp"]).lower()] > 1: x["disp"] = f'{x["disp"]} ({x["muni"]})'
# slugs únicos
used=set(EXISTING)
for x in recs:
    base = "es-"+slugify(x["disp"])[:70].strip("-")
    s=base; i=2
    while s in used: s=f"{base}-{i}"; i+=1
    used.add(s); x["slug"]=s
# dominios: solo si no los comparte otro establecimiento
dc = collections.Counter(x["dom"] for x in recs if x["dom"])
for x in recs:
    if x["dom"] and dc[x["dom"]]>1: x["dom"]=None
q = lambda s: "NULL" if s is None else "'"+s.replace("'","''")+"'"
with open(out,"w",encoding="utf-8") as f:
    f.write("""-- 0017 · Directorio: establecimientos hoteleros en alta del Registro de Turismo de la Comunitat Valenciana
-- (Generalitat Valenciana, datos abiertos, fichero listarthoteles adjuntado por Maite el 26/12/2026).
-- Hoteles, hostales y pensiones en ALTA. Se excluyen nombres que parecen de persona física.
-- tax_id = GVATUR:<signatura del registro>, porque el registro no publica el NIF. Añade municipio, comarca y provincia.
alter table app.companies add column if not exists municipality text;
alter table app.companies add column if not exists comarca text;
alter table app.companies add column if not exists province text;
create index if not exists companies_comarca_idx on app.companies (comarca) where comarca is not null;

create temp table h17(t text, ln text, dn text, sl text, mu text, co text, pr text, dom text) on commit drop;
insert into h17 values
""")
    f.write(",\n".join(f"({q('GVATUR:'+x['sig'])},{q(x['legal'])},{q(x['disp'])},{q(x['slug'])},{q(x['muni'])},{q(x['comarca'])},{q(x['prov'])},{q(x['dom'])})" for x in recs))
    f.write(""";

insert into app.companies(country_iso2, tax_id, legal_name, display_name, sector_code, slug, municipality, comarca, province)
select 'ES', t, ln, dn, 'I', sl, mu, co, pr from h17
on conflict (country_iso2, tax_id) do nothing;

insert into private.company_identifiers(country_iso2, kind, value, company_id, verified)
select 'ES', 'ALIAS', app.normalize_employer(h.ln), c.id, false
from h17 h join app.companies c on c.country_iso2 = 'ES' and c.tax_id = h.t
where length(app.normalize_employer(h.ln)) >= 3
on conflict do nothing;

insert into private.company_identifiers(country_iso2, kind, value, company_id, verified)
select 'ES', 'DOMAIN', h.dom, c.id, false
from h17 h join app.companies c on c.country_iso2 = 'ES' and c.tax_id = h.t
where h.dom is not null
on conflict do nothing;
""")
mb=[x for x in recs if x["comarca"]=="La Marina Baixa"]
print("alta",len(alta),"cargadas",len(recs),"personas",len(skipped_person),"MB",len(mb),"dominios",sum(1 for x in recs if x["dom"]))
print("ej personas:",skipped_person[:15])
print("ej:",[ (x["disp"],x["muni"],x["slug"]) for x in mb[:8]])
