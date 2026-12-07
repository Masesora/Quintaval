# Auditoría de Quintaval con MiroFish

MiroFish (https://github.com/666ghj/MiroFish, AGPL-3.0) simula cómo reacciona una
población de agentes ante un documento: lee la semilla, crea perfiles (trabajadores,
candidatos, responsables de RR. HH., periodistas…), los hace publicar y reaccionar en
redes simuladas y redacta un informe.

Esta carpeta contiene lo que MiroFish necesita para auditar Quintaval:

| Archivo | Para qué |
| --- | --- |
| `semilla-quintaval.md` | Documento que se sube a MiroFish: qué es Quintaval, cómo se vota, qué se ve |
| `escenarios.md` | Los tres «requisitos de simulación» que se pegan en MiroFish, uno por ejecución |
| `env.ejemplo` | Configuración sin claves. Las claves nunca van al repositorio ni al chat |

## Cómo ejecutarlo (en tu ordenador)

Requisitos: Node.js 18+, Python 3.11 o 3.12 (no 3.13) y `uv`.

```bash
git clone https://github.com/666ghj/MiroFish.git
cd MiroFish
cp /ruta/a/Quintaval/audit/mirofish/env.ejemplo .env   # y rellena las dos claves
npm run setup:all
npm run dev            # abre http://localhost:3000
```

1. Sube `semilla-quintaval.md`.
2. Pega el escenario 1 de `escenarios.md` como requisito de simulación.
3. Empieza con **20–30 rondas**: el consumo crece con las rondas y el número de agentes.
4. Descarga el informe y repite con los escenarios 2 y 3.
5. Guarda los informes en esta carpeta (`informe-1.md`, …) y pídeme el análisis.

## Claves que necesitas

- **LLM_API_KEY**: tu clave de Anthropic (consola de Anthropic → API keys). MiroFish
  habla el formato de OpenAI; Anthropic ofrece un punto de acceso compatible.
- **ZEP_API_KEY**: cuenta gratuita en https://app.getzep.com (memoria de los agentes).
  MiroFish no funciona sin ella.

Alternativa sin Zep: la variante https://github.com/amadad/mirofish admite Anthropic de
forma nativa (`LLM_PROVIDER=anthropic`) y guarda el grafo en local.
