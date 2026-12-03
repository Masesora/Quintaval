"""Genera un Informe de Vida Laboral SINTÉTICO con datos inventados, para probar
el lector del navegador. Imita la maqueta oficial (cabecera, NAF y tabla de
situaciones). No contiene datos de ninguna persona real.
Uso: python3 scripts/make-synthetic-vida-laboral.py tests/fixtures"""
import sys
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfgen import canvas
from pypdf import PdfReader, PdfWriter

out = sys.argv[1] if len(sys.argv) > 1 else "tests/fixtures"
path = f"{out}/vida-laboral-sintetica.pdf"
c = canvas.Canvas(path, pagesize=landscape(A4))
W, H = landscape(A4)
c.setFont("Helvetica-Bold", 13)
c.drawString(40, H - 50, "TESORERÍA GENERAL DE LA SEGURIDAD SOCIAL")
c.drawString(40, H - 70, "INFORME DE VIDA LABORAL")
c.setFont("Helvetica", 9)
c.drawString(40, H - 100, "Nombre: PERSONA DE PRUEBA SINTÉTICA")
c.drawString(40, H - 114, "DNI: 00000000T")
c.drawString(40, H - 128, "Número de la Seguridad Social: 28 1234567890")
c.drawString(40, H - 142, "Domicilio: CALLE INVENTADA 1, 28000 MADRID")
cols = [40, 110, 210, 450, 525, 600, 675, 715, 760]
heads = ["Régimen", "Código Cuenta Cot.", "Empresa", "F. Alta", "F. Efecto", "F. Baja", "C.T.", "G.C.", "Días"]
y = H - 180
c.setFont("Helvetica-Bold", 8)
for x, h in zip(cols, heads):
    c.drawString(x, y, h)
rows = [
    ("GENERAL", "0111 46 100000017", "CONSTRUCCIONES PONIENTE S.L.", "01.02.2023", "01.02.2023", "", "100", "05", "1035"),
    ("GENERAL", "0111 28 200000021", "BRISA SOFTWARE S.L.", "15.03.2019", "15.03.2019", "31.12.2020", "100", "02", "658"),
    ("GENERAL", "0111 28 200000021", "BRISA SOFTWARE S.L.", "01.01.2021", "01.01.2021", "31.01.2023", "189", "02", "761"),
    ("GENERAL", "0111 46 300000033", "SERVICIO PUBLICO DE EMPLEO ESTATAL", "01.10.2018", "01.10.2018", "14.03.2019", "", "", "165"),
    ("GENERAL", "0111 03 400000045", "HOTELES FARO S.A.", "01.06.2016", "01.06.2016", "30.09.2018", "401", "10", "852"),
    ("GENERAL", "0111 03 500000059", "RESTAURANTE LA ESQUINA S.L.", "01.07.2009", "01.07.2009", "31.08.2010", "401", "10", "427"),
]
c.setFont("Helvetica", 8)
for r in rows:
    y -= 16
    for x, v in zip(cols, r):
        c.drawString(x, y, v)
c.drawString(40, 60, "Código Seguro de Verificación: SINTETICO-0000-0000 (documento de prueba, sin validez)")
c.save()

w = PdfWriter(clone_from=PdfReader(path))
w.encrypt(user_password="prueba123", owner_password=None)
with open(f"{out}/vida-laboral-sintetica-cifrada.pdf", "wb") as f:
    w.write(f)
print("ok", path)
