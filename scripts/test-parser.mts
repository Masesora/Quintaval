// Prueba del lector de vida laboral con el PDF sintético (sin datos reales).
// Usa el mismo agrupado de líneas que el navegador (lib/pdf-lines.ts).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { groupLines, lineText, type PdfTextItem } from "../lib/pdf-lines";
import { parseVidaLaboral, RecordParseError } from "../lib/vida-laboral";
import { parseShared } from "../lib/link-parser";
import { looksLikePerson } from "../lib/person";

async function lines(path: string, password?: string) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(path)), password, isEvalSupported: false }).promise;
  const out: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const c = await (await doc.getPage(p)).getTextContent();
    out.push(...groupLines(c.items as PdfTextItem[]).map(lineText));
  }
  await doc.destroy();
  return out;
}

const today = new Date(2026, 11, 3);
const r = parseVidaLaboral(await lines("tests/fixtures/vida-laboral-sintetica.pdf"), today);
assert.equal(r.workerId, "281234567890", "NAF");
assert.deepEqual(r.employments.map((e) => [e.employerName, e.ccc, e.start, e.end]), [
  ["CONSTRUCCIONES PONIENTE S.L.", "46100000017", "2023-02", null],
  ["BRISA SOFTWARE S.L.", "28200000021", "2019-03", "2023-01"],
  ["HOTELES FARO S.A.", "03400000045", "2016-06", "2018-09"],
], "empleos de los últimos 10 años, contratos unidos y sin el SEPE");
assert.deepEqual(r.older.map((e) => e.employerName), ["RESTAURANTE LA ESQUINA S.L."], "empleo de 2010 fuera de la ventana");
const flat = JSON.stringify(r);
for (const secret of ["PERSONA DE PRUEBA", "00000000T", "CALLE INVENTADA", "1035"]) {
  assert.ok(!flat.includes(secret), `no debe salir del dispositivo: ${secret}`);
}
console.log("OK lector · 3 empleos, contratos unidos, SEPE fuera, sin datos personales");

// PDF con contraseña: sin ella falla con PasswordException; con ella se lee igual
await assert.rejects(lines("tests/fixtures/vida-laboral-sintetica-cifrada.pdf"), (e: { name?: string }) => e.name === "PasswordException");
const r2 = parseVidaLaboral(await lines("tests/fixtures/vida-laboral-sintetica-cifrada.pdf", "prueba123"), today);
assert.equal(r2.employments.length, 3);
console.log("OK PDF cifrado · se descifra en el dispositivo con la contraseña");

assert.throws(() => parseVidaLaboral(["Factura 2026", "Total 12,00"]), (e) => e instanceof RecordParseError && e.reason === "not_record");
console.log("OK documento que no es vida laboral → rechazado");

// Enlaces compartidos
const maps = parseShared({ text: "Construcciones Poniente S.L.\nCalle Mayor 3, Benidorm\nhttps://maps.app.goo.gl/AbCdEf123" });
assert.equal(maps.kind, "gmaps"); assert.equal(maps.name, "Construcciones Poniente S.L."); assert.equal(maps.expandable, "https://maps.app.goo.gl/AbCdEf123");
const mapsLong = parseShared({ url: "https://www.google.com/maps/place/Construcciones+Poniente/@38.5,-0.1,17z/data=!3m1!4b1!4m6!3m5!1s0x12a1b2c3:0xdeadbeef!8m2" });
assert.equal(mapsLong.gmaps, "0x12a1b2c3:0xdeadbeef"); assert.equal(mapsLong.name, "Construcciones Poniente");
const li = parseShared({ url: "https://www.linkedin.com/company/construcciones-poniente/", title: "Construcciones Poniente | LinkedIn" });
assert.equal(li.linkedin, "construcciones-poniente"); assert.equal(li.name, "Construcciones Poniente");
const web = parseShared({ url: "https://careers.construccionesponiente.es/ofertas", title: "Trabaja con nosotros – Construcciones Poniente" });
assert.equal(web.domain, "construccionesponiente.es"); assert.equal(web.country, "ES");
const indeed = parseShared({ url: "https://es.indeed.com/viewjob?jk=1", title: "Encargado de obra - Construcciones Poniente - Benidorm | Indeed.com" });
assert.equal(indeed.kind, "job"); assert.equal(indeed.name, "Construcciones Poniente");
const ij = parseShared({ url: "https://www.infojobs.net/benidorm/encargado/of-i123", text: "Oferta de trabajo de Encargado de obra en Construcciones Poniente" });
assert.equal(ij.name, "Construcciones Poniente");
console.log("OK enlaces · Maps, LinkedIn, web corporativa, Indeed e InfoJobs");

assert.ok(looksLikePerson("Manoli Torres")); assert.ok(looksLikePerson("María José García López"));
assert.ok(!looksLikePerson("Construcciones Poniente S.L.")); assert.ok(!looksLikePerson("Manuel Torres S.L."));
assert.ok(looksLikePerson("Taller", "12345678Z"));
console.log("OK personas físicas");
