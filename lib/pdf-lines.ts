/** Agrupa los fragmentos de texto de una página de pdf.js en filas. Puro: sirve en navegador, Node y pruebas. */
export interface PdfTextItem { str: string; transform: number[]; width: number; height: number }
export interface PdfLine { y: number; items: { x: number; w: number; h: number; str: string }[] }

export function groupLines(items: PdfTextItem[]): PdfLine[] {
  const lines: PdfLine[] = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const x = it.transform[4]!;
    const y = it.transform[5]!;
    const line = lines.find((l) => Math.abs(l.y - y) <= 2.5);
    const entry = { x, w: it.width, h: it.height || Math.abs(it.transform[3]!), str: it.str };
    if (line) line.items.push(entry); else lines.push({ y, items: [entry] });
  }
  for (const l of lines) l.items.sort((a, b) => a.x - b.x);
  return lines.sort((a, b) => b.y - a.y);
}

export const lineText = (l: PdfLine) => l.items.map((i) => i.str).join("  ");
