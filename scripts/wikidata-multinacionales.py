#!/usr/bin/env python3
"""
Carga de multinacionales desde Wikidata para el directorio de Quintaval.

Uso:
  python3 scripts/wikidata-multinacionales.py              # consulta Wikidata
  python3 scripts/wikidata-multinacionales.py --min 20000  # umbral de empleados
  python3 scripts/wikidata-multinacionales.py --json raw.json  # usa un volcado ya descargado

Requiere acceso de red a query.wikidata.org (o un volcado JSON de la consulta SPARQL).

Criterio: empresas activas (sin fecha de disolución) con >= --min empleados según
Wikidata (P1128), país de sede con código ISO (P17 -> P297) y sector asignable a una
sección ISIC. Se excluyen las de sede en España: entran por el flujo con CIF verificado.

Identificador: LEI (P1278) si existe; si no, el QID de Wikidata («WD:Q…»). Ninguno es
un identificador fiscal nacional; el CIF/EIN/etc. se añade al verificarlas una a una.

Salidas:
  supabase/seed/companies_multinacionales.csv   (para revisión)
  supabase/seed/multinacionales_sin_sector.csv  (no entran: sector sin asignar)
  supabase/migrations/0014_multinacionales_wikidata.sql
"""
import argparse, csv, json, re, sys, unicodedata, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENDPOINT = "https://query.wikidata.org/sparql"
UA = "QuintavalDirectoryLoader/1.0 (https://github.com/Masesora/quintaval)"

QUERY = """
SELECT ?c ?cLabelEs ?cLabelEn ?emp ?iso2 ?countryEs ?countryEn ?lei ?web
       (GROUP_CONCAT(DISTINCT STRAFTER(STR(?ind), "entity/"); separator="|") AS ?inds)
       (GROUP_CONCAT(DISTINCT ?indEn; separator="|") AS ?indLabels)
WHERE {
  VALUES ?type { wd:Q4830453 wd:Q891723 wd:Q6881511 wd:Q783794 wd:Q1589009 wd:Q2085381 }
  ?c wdt:P31 ?type ;
     wdt:P1128 ?emp ;
     wdt:P17 ?country .
  FILTER(?emp >= %(min)d)
  FILTER NOT EXISTS { ?c wdt:P576 [] }
  ?country wdt:P297 ?iso2 .
  OPTIONAL { ?c rdfs:label ?cLabelEs FILTER(LANG(?cLabelEs) = "es") }
  OPTIONAL { ?c rdfs:label ?cLabelEn FILTER(LANG(?cLabelEn) = "en") }
  OPTIONAL { ?country rdfs:label ?countryEs FILTER(LANG(?countryEs) = "es") }
  OPTIONAL { ?country rdfs:label ?countryEn FILTER(LANG(?countryEn) = "en") }
  OPTIONAL { ?c wdt:P1278 ?lei }
  OPTIONAL { ?c wdt:P856 ?web }
  OPTIONAL { ?c wdt:P452 ?ind . OPTIONAL { ?ind rdfs:label ?indEn FILTER(LANG(?indEn) = "en") } }
}
GROUP BY ?c ?cLabelEs ?cLabelEn ?emp ?iso2 ?countryEs ?countryEn ?lei ?web
"""

# Palabras clave del sector (etiqueta inglesa de P452) -> sección ISIC Rev.4.
# Orden: la primera regla que casa gana. Más específicas primero.
ISIC_RULES = [
    ("K", r"bank|insurance|financ|asset management|investment|payment|credit|reinsurance|brokerage|stock exchange"),
    ("L", r"real estate|property"),
    ("I", r"hotel|hospitality|restaurant|fast food|catering|food service|coffee"),
    ("H", r"airline|aviation|shipping|logistic|courier|postal|railway|rail transport|transport|freight|trucking|delivery"),
    ("B", r"mining|petroleum|oil|natural gas|coal|metals and mining"),
    ("J", r"software|internet|telecom|information technology|it service|\bmedia\b|mass media|broadcast|publishing|video game|computer|cloud|search engine|social network|entertainment"),
    # Fabricantes de equipo eléctrico/energético: industria (C), no suministro (D).
    ("C", r"aerospace|arms industry|semiconductor|electronic|electrical (industry|engineering|equipment)|home appliance|aluminium|industrial manufacturing|energy (technology|engineering)|mechanical engineering"),
    ("D", r"electric power|electricity|hydroelectric|energy (supply|industry|sector)|nuclear industry|power generation|natural gas distribution|utilit"),
    ("E", r"waste|water supply|recycling"),
    ("F", r"construction|engineering and construction|infrastructure|civil engineering"),
    ("Q", r"health ?care|hospital|medical service"),
    ("N", r"staffing|employment agency|security service|facility|outsourcing|business process|call cent|cleaning|rental|travel agency|recruit"),
    ("M", r"consult|professional services|accounting|audit|advertising|law firm|legal|market research|architecture"),
    ("G", r"retail|wholesale|supermarket|e-commerce|department store|distribution|automotive dealer|grocery|fashion retail"),
    ("C", r"manufactur|automotive|automobile|vehicle|pharmaceutical|chemical|steel|aerospace|defen|semiconductor|electronics|food|beverage|brewing|tobacco|textile|apparel|cosmetic|consumer goods|machinery|industrial|conglomerate|paper|glass|tire|biotechnology"),
    ("P", r"education|university"),
    ("R", r"gambling|casino|sport|amusement"),
    ("A", r"agricultur|fishing|forestry"),
]

# Desambiguadores de Wikidata que no forman parte del nombre: «BYD (Compañía)», «Obi (tienda)».
DISAMBIG = re.compile(r"\s*\([^)]*\b(empresa|compañía|compania|company|tienda|store|chain|ropa|corporation)\b[^)]*\)$", re.I)

# Entradas históricas que Wikidata no marca como disueltas pero comparten LEI con su sucesora.
EXCLUDE = {"Q80978"}  # Hewlett-Packard (escindida en 2015; el LEI es de HP Inc., Q21404084)

FORMS = r"\b(S\.?A\.?U?|S\.?L\.?U?|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LTD|LIMITED|PLC|LLC|AG|SE|NV|N\.V\.|BV|GMBH|SPA|S\.P\.A\.|SAS|KGAA|AB|ASA|OYJ|HOLDINGS?|GROUP|GRUPO)\b\.?"


def fetch(min_emp: int) -> dict:
    q = QUERY % {"min": min_emp}
    url = ENDPOINT + "?" + urllib.parse.urlencode({"query": q, "format": "json"})
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/sparql-results+json"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.load(r)


def v(b, k):
    return b[k]["value"] if k in b else ""


def isic(labels: str) -> str:
    text = labels.lower()
    for code, pat in ISIC_RULES:
        if re.search(pat, text):
            return code
    return ""


def slugify(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:60]


def domain(url: str) -> str:
    host = urllib.parse.urlparse(url).hostname or ""
    return host[4:] if host.startswith("www.") else host


def sql(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--min", type=int, default=20000, help="empleados mínimos (por defecto 20000)")
    ap.add_argument("--json", help="volcado SPARQL JSON ya descargado")
    a = ap.parse_args()

    data = json.load(open(a.json)) if a.json else fetch(a.min)
    rows = data["results"]["bindings"]

    best = {}  # una fila por QID: la de más empleados
    for b in rows:
        qid = v(b, "c").rsplit("/", 1)[-1]
        if qid in EXCLUDE:
            continue
        emp = int(float(v(b, "emp") or 0))
        if qid not in best or emp > best[qid]["employees"]:
            name = DISAMBIG.sub("", v(b, "cLabelEs") or v(b, "cLabelEn")).strip()
            if not name or re.fullmatch(r"Q\d+", name):
                continue
            best[qid] = {
                "qid": qid, "name": name, "name_en": v(b, "cLabelEn"), "employees": emp,
                "iso2": v(b, "iso2").upper(), "country_es": v(b, "countryEs"), "country_en": v(b, "countryEn"),
                "lei": v(b, "lei"), "domain": domain(v(b, "web")),
                "industries": v(b, "indLabels"), "sector": isic(v(b, "indLabels")),
            }

    companies = [c for c in best.values() if c["iso2"] != "ES"]
    ok = sorted([c for c in companies if c["sector"]], key=lambda c: -c["employees"])
    pending = sorted([c for c in companies if not c["sector"]], key=lambda c: -c["employees"])

    seed = ROOT / "supabase/seed"
    cols = ["country_iso2", "tax_id", "legal_name", "display_name", "sector", "aliases", "domain", "employees", "wikidata", "source_url"]
    slugs = set()
    with open(seed / "companies_multinacionales.csv", "w", newline="") as f:
        w = csv.writer(f); w.writerow(cols)
        for c in ok:
            c["tax_id"] = c["lei"] or f"WD:{c['qid']}"
            alias = {c["name"].upper(), c["name_en"].upper()} - {""}
            c["aliases"] = sorted(alias)
            base = f"{c['iso2'].lower()}-{slugify(c['name'])}"
            slug, n = base, 2
            while slug in slugs:
                slug, n = f"{base}-{n}", n + 1
            slugs.add(slug); c["slug"] = slug
            w.writerow([c["iso2"], c["tax_id"], c["name"], c["name"], c["sector"], "|".join(c["aliases"]),
                        c["domain"], c["employees"], c["qid"], f"https://www.wikidata.org/wiki/{c['qid']}"])
    with open(seed / "multinacionales_sin_sector.csv", "w", newline="") as f:
        w = csv.writer(f); w.writerow(["country_iso2", "name", "employees", "industries_wikidata", "wikidata"])
        for c in pending:
            w.writerow([c["iso2"], c["name"], c["employees"], c["industries"], c["qid"]])

    countries = {}
    for c in ok:
        es, en = countries.get(c["iso2"], ("", ""))
        countries[c["iso2"]] = (es or c["country_es"] or c["country_en"], en or c["country_en"] or c["country_es"])
    countries = {i: (es or i, en or i) for i, (es, en) in countries.items()}

    out = [
        "-- 0014 · Multinacionales desde Wikidata (generado por scripts/wikidata-multinacionales.py).",
        f"-- {len(ok)} empresas con >= {a.min} empleados, sede fuera de España. Fuente: Wikidata (CC0).",
        "-- Identificador: LEI si existe; si no, QID de Wikidata. Dominios sin verificar (no sirven",
        "-- para la prueba por email hasta revisión manual).",
        "",
        "alter table private.company_identifiers drop constraint if exists company_identifiers_kind_check;",
        "alter table private.company_identifiers add constraint company_identifiers_kind_check",
        "  check (kind in ('CIF','CCC','EIN','RFC','CUIT','NIT','NIPC','UTR','STNR','ALIAS','DOMAIN','LINKEDIN','GMAPS','LEI','WIKIDATA'));",
        "",
        "insert into app.countries(iso2, names, default_locale, doc_types, is_active) values",
        ",\n".join(f"  ({sql(i)}, {sql(json.dumps({'es': es, 'en': en}, ensure_ascii=False))}::jsonb, 'en', '{{}}', true)"
                   for i, (es, en) in sorted(countries.items())),
        "on conflict (iso2) do nothing;",
        "",
        "insert into app.companies(country_iso2, tax_id, legal_name, display_name, sector_code, slug) values",
        ",\n".join(f"  ({sql(c['iso2'])}, {sql(c['tax_id'])}, {sql(c['name'])}, {sql(c['name'])}, {sql(c['sector'])}, {sql(c['slug'])})" for c in ok),
        "on conflict (country_iso2, tax_id) do nothing;",
        "",
        "insert into private.company_identifiers(country_iso2, kind, value, company_id, verified)",
        "select c.country_iso2, v.kind, v.val, c.id, v.ok from (values",
    ]
    ids = []
    for c in ok:
        t = sql(c["tax_id"])
        ids.append(f"  ('WIKIDATA', {sql(c['qid'])}, {t}, true)")
        if c["lei"]:
            ids.append(f"  ('LEI', {sql(c['lei'])}, {t}, true)")
        for al in c["aliases"]:
            ids.append(f"  ('ALIAS', app.normalize_employer({sql(al)}), {t}, true)")
        if c["domain"]:
            ids.append(f"  ('DOMAIN', {sql(c['domain'])}, {t}, false)")
    out += [",\n".join(ids),
            ") as v(kind, val, tax_id, ok)",
            "join app.companies c on c.tax_id = v.tax_id and c.country_iso2 <> 'ES'",
            "on conflict do nothing;", ""]
    (ROOT / "supabase/migrations/0014_multinacionales_wikidata.sql").write_text("\n".join(out))

    print(f"Filas SPARQL: {len(rows)} · empresas únicas: {len(best)} · fuera de España: {len(companies)}")
    print(f"Con sector ISIC (entran): {len(ok)} · sin sector (revisión): {len(pending)} · países: {len(countries)}")


if __name__ == "__main__":
    sys.exit(main())
