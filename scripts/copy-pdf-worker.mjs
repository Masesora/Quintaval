// Copia el worker y las fuentes estándar de pdf.js a /public: el lector de
// documentos funciona en el propio dispositivo, sin CDN de terceros.
import { cpSync, copyFileSync, mkdirSync } from "node:fs";
mkdirSync("public/pdfjs", { recursive: true });
copyFileSync("node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs", "public/pdf.worker.min.mjs");
cpSync("node_modules/pdfjs-dist/standard_fonts", "public/pdfjs/standard_fonts", { recursive: true });
