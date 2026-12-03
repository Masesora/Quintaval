#!/usr/bin/env python3
"""Genera supabase/migrations/0004_seed_companies_es.sql desde supabase/seed/companies_es.csv.
Uso: python3 scripts/build-seed-sql.py"""
import csv, re, unicodedata, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
src = root / "supabase/seed/companies_es.csv"
out = root / "supabase/migrations/0004_seed_companies_es.sql"

def lit(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"

def slug(s: str) -> str:
    s = unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")

rows = list(csv.DictReader(open(src, encoding="utf-8")))
lines = [
    "-- =============================================================================",
    "-- QUINTAVAL · 0004 · Directorio inicial: empleadores reales en España con 0 votos",
    "-- GENERADO por scripts/build-seed-sql.py desde supabase/seed/companies_es.csv. No editar a mano.",
    "-- Fuente de NIF y razón social: Agencia Tributaria, relación de sociedades ejercicio 2026",
    "-- (Impuesto sobre Transacciones Financieras). Dígitos de control validados con scripts/validate-cif.py.",
    "-- =============================================================================",
    "begin;",
]
for r in rows:
    tax = re.sub(r"[^A-Z0-9]", "", r["tax_id"].upper())
    lines.append(
        "insert into app.companies(country_iso2, tax_id, legal_name, display_name, sector_code, slug) values "
        f"('ES', {lit(tax)}, {lit(r['legal_name'])}, {lit(r['display_name'])}, {lit(r['sector'])}, {lit('es-' + slug(r['display_name']))}) "
        "on conflict (country_iso2, tax_id) do update set legal_name = excluded.legal_name, display_name = excluded.display_name, sector_code = excluded.sector_code;"
    )
    lines.append(
        "insert into private.company_identifiers(country_iso2, kind, value, company_id) "
        f"select 'ES', 'CIF', {lit(tax)}, id from app.companies where country_iso2 = 'ES' and tax_id = {lit(tax)} on conflict do nothing;"
    )
    names = [r["legal_name"]] + [a for a in r["aliases"].split("|") if a.strip()]
    for a in names:
        lines.append(
            "insert into private.company_identifiers(country_iso2, kind, value, company_id) "
            f"select 'ES', 'ALIAS', app.normalize_employer({lit(a)}), id from app.companies "
            f"where country_iso2 = 'ES' and tax_id = {lit(tax)} on conflict do nothing;"
        )
lines.append("commit;")
out.write_text("\n".join(lines) + "\n", encoding="utf-8")
print(f"{len(rows)} empresas → {out.relative_to(root)}")
