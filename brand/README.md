# Marca Quintaval

Kit de logotipos y guía básica de uso. Todos los archivos tienen el texto convertido a trazos: no hace falta instalar ninguna fuente para abrirlos ni para imprimirlos.

## Logotipo

El logotipo combina el **símbolo** (la lupa con forma de Q y cinco puntos, uno por cada pilar) con el **nombre** «Quintaval», compuesto en Newsreader Medium.

| Versión | Úsala en |
|---|---|
| `quintaval-horizontal` | Uso principal, sobre fondos claros (papel o blanco) |
| `quintaval-horizontal-negativo` | Sobre azul marino u otros fondos oscuros |
| `quintaval-vertical` / `-negativo` | Espacios cuadrados o estrechos: perfiles, carteles, merchandising |
| `quintaval-nombre` / `-negativo` | Cuando el símbolo ya aparece cerca o no cabe |
| `quintaval-simbolo` | Icono de app, favicon, avatar de redes |
| `-mono-azul` / `-mono-blanco` | Impresión a una tinta, grabados, sellos, fondos de color o fotografía |

## Carpetas

```
brand/
├── web/
│   ├── svg/       Vectorial para web (todas las versiones)
│   ├── png/       Mapas de bits con fondo transparente (800, 1600 y 3200 px de ancho; símbolo a 512 y 1024)
│   └── favicon/   favicon.svg, favicon.ico, 16/32/48 px, apple-touch-icon (180), icon-192/512, maskable-512
└── imprenta/
    ├── pdf/       Vectorial para imprenta (RGB; ver nota sobre CMYK)
    └── svg/       Copia vectorial para Illustrator, Affinity o Inkscape
```

## Colores

La marca tiene cuatro colores. No se añaden otros.

| Color | HEX | RGB | CMYK orientativo | Uso |
|---|---|---|---|---|
| Azul marino | `#0F172A` | 15 23 42 | 90 75 45 60 | Texto, fondo de marca, fondo del símbolo |
| Papel | `#F2EADB` | 242 234 219 | 3 6 15 0 | Fondo general |
| Turquesa | `#1FB2AA` | 31 178 170 | 75 0 40 0 | Aro de la lupa, fichas, barras, cinta en vivo |
| Rosa chicle | `#FF4FA3` | 255 79 163 | 0 78 5 0 | Mango de la lupa, llamadas a la acción, notas bajas |

**Nota técnica para la web (no son colores de marca).** Para que los textos pequeños cumplan el contraste mínimo sobre papel, la web usa dos tonos oscurecidos de los anteriores: turquesa para texto `#0B625D` y rosa para texto `#B0175F`. No se usan en logotipos ni en piezas gráficas.

**Nota sobre CMYK.** Los PDF están en RGB. Los valores CMYK de la tabla son orientativos: la imprenta debe convertirlos con su perfil (por ejemplo FOGRA39 para papel estucado) y validar con una prueba de color. El rosa chicle queda fuera de la gama CMYK y en cuatricromía sale más apagado; en piezas importantes conviene imprimirlo como tinta directa, eligiendo la tinta sobre una prueba física.

**Contraste.** Sobre turquesa y rosa chicle el texto siempre va en azul marino, nunca en blanco.

## Tipografía

- **Newsreader** (serif editorial): logotipo, titulares y cifras. Logotipo en peso 500 (Medium), tamaño óptico 72, espaciado −3 %.
- **Inter** (palo seco): textos, botones e interfaz.

Las dos tienen licencia SIL Open Font License: libres para uso comercial, incluido el logotipo.

## Reglas de uso

- **Espacio de respeto:** deja libre alrededor del logotipo, como mínimo, un cuarto de la altura del símbolo. Los archivos ya incluyen ese margen.
- **Tamaño mínimo:** horizontal, 120 px de ancho en pantalla y 25 mm impreso; símbolo, 16 px y 6 mm.
- **No:** cambiar los colores del símbolo (salvo las versiones mono), deformarlo, rotarlo, añadir sombras o contornos, recomponer el nombre con otra letra, ni colocarlo sobre fondos que no dejen leerlo.
