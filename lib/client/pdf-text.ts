"use client";

/**
 * Lectura de PDF en el navegador con pdf.js. El archivo y su contraseña no
 * salen nunca del dispositivo: aquí solo se extrae texto o se tapa contenido.
 */
import type { PDFDocumentProxy, TextItem } from "pdfjs-dist/types/src/display/api";
import { groupLines, lineText } from "@/lib/pdf-lines";

export class PdfPasswordError extends Error {
  constructor(public reason: "needed" | "wrong") { super(reason); }
}

async function lib() {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  return pdfjs;
}

async function open(file: File, password?: string): Promise<PDFDocumentProxy> {
  const pdfjs = await lib();
  const data = new Uint8Array(await file.arrayBuffer());
  try {
    return await pdfjs.getDocument({ data, password, isEvalSupported: false, standardFontDataUrl: "/pdfjs/standard_fonts/" }).promise;
  } catch (e) {
    const err = e as { name?: string; code?: number };
    if (err.name === "PasswordException") throw new PdfPasswordError(err.code === 2 ? "wrong" : "needed");
    throw e;
  } finally {
    // pdf.js transfiere el búfer al worker (queda «desconectado»): borrarlo entonces lanza un error.
    try { if (data.byteLength) data.fill(0); } catch { /* ya transferido */ }
  }
}

/** Texto del PDF agrupado por filas, de arriba abajo y página a página. */
export async function pdfLines(file: File, password?: string): Promise<string[]> {
  const doc = await open(file, password);
  try {
    const out: string[] = [];
    for (let p = 1; p <= Math.min(doc.numPages, 20); p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      out.push(...groupLines(content.items as TextItem[]).map(lineText));
    }
    return out;
  } finally {
    await doc.destroy();
  }
}

/**
 * Para la vía de último recurso (lectura con IA): dibuja el PDF y tapa en negro
 * todas las líneas salvo las que debe ver la IA (cabecera del informe, número
 * de afiliación y filas con empresa y fechas). Devuelve una sola imagen PNG.
 */
export async function redactedPng(file: File, keep: (line: string) => boolean, password?: string): Promise<File> {
  const doc = await open(file, password);
  try {
    const canvases: HTMLCanvasElement[] = [];
    for (let p = 1; p <= Math.min(doc.numPages, 4); p++) {
      const page = await doc.getPage(p);
      const viewport = page.getViewport({ scale: 1.6 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext("2d")!;
      await page.render({ canvasContext: ctx, viewport }).promise;
      const content = await page.getTextContent();
      ctx.fillStyle = "#000";
      for (const l of groupLines(content.items as TextItem[])) {
        if (keep(lineText(l))) continue;
        for (const it of l.items) {
          const [x1, y1] = viewport.convertToViewportPoint(it.x, l.y);
          const [x2, y2] = viewport.convertToViewportPoint(it.x + it.w, l.y + it.h);
          ctx.fillRect(Math.min(x1!, x2!) - 2, Math.min(y1!, y2!) - 2, Math.abs(x2! - x1!) + 4, Math.abs(y2! - y1!) + 5);
        }
      }
      canvases.push(canvas);
    }
    const out = document.createElement("canvas");
    out.width = Math.max(...canvases.map((c) => c.width));
    out.height = canvases.reduce((a, c) => a + c.height, 0);
    const octx = out.getContext("2d")!;
    let y = 0;
    for (const c of canvases) { octx.drawImage(c, 0, y); y += c.height; c.width = 0; }
    const blob = await new Promise<Blob>((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
    out.width = 0;
    return new File([blob], "documento-tapado.png", { type: "image/png" });
  } finally {
    await doc.destroy();
  }
}
