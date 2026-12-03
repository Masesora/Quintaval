#!/usr/bin/env python3
"""Valida el dígito de control de CIF españoles (letras A-H, J, N, P-S, U-W)."""
import csv, sys

def cif_ok(cif: str) -> bool:
    cif = cif.strip().upper()
    if len(cif) != 9 or cif[0] not in "ABCDEFGHJNPQRSUVW" or not cif[1:8].isdigit():
        return False
    d = cif[1:8]
    even = sum(int(d[i]) for i in (1, 3, 5))
    odd = sum(sum(divmod(int(d[i]) * 2, 10)) for i in (0, 2, 4, 6))
    ctrl = (10 - (even + odd) % 10) % 10
    letter = "JABCDEFGHI"[ctrl]
    last = cif[8]
    if cif[0] in "PQRSNW":
        return last == letter
    if cif[0] in "ABEH":
        return last == str(ctrl)
    return last in (str(ctrl), letter)

if __name__ == "__main__":
    bad = 0
    with open(sys.argv[1], newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if not cif_ok(row["tax_id"]):
                bad += 1
                print("CIF NO VÁLIDO:", row["tax_id"], row["display_name"])
    print("OK" if bad == 0 else f"{bad} errores")
    sys.exit(1 if bad else 0)
