# Portal de socios · Eco Sport Club

Sitio estático (GitHub Pages) con cuatro secciones: avance del mes, cierre de mes, informes mensuales y reuniones de socios.

## Cómo funciona
- Los tableros leen en vivo las hojas de Google Sheets del club; no se guardan cifras en este repositorio.
- Los documentos se abren desde Google Drive. La sección "Carpeta en vivo" muestra lo que haya en cada carpeta.
- El índice del portal es la pestaña `Portal` de la hoja de datos del cierre. Cada fila publica un documento o la hoja de avance de un mes, sin cambiar código:

  | Columna | Contenido |
  |---|---|
  | `seccion` | `avance`, `informes` o `reuniones` |
  | `periodo` | `AAAA-MM`, como texto |
  | `id_archivo` | Id del archivo en Google Drive |
  | `tipo` | `PDF`, `DOC`, `HOJA` |
  | `nombre` | Opcional; vacío muestra "Mes AAAA" |
  | `nota` | Opcional; segunda línea de la tarjeta |

  La tarea de cierre mensual agrega el informe del mes y la hoja de avance del mes nuevo. "Avance del mes" muestra el mes más reciente que ya tenga días. Si la pestaña falta, se usa lo que trae `assets/vault.js`.
- "Cierre de mes" muestra un mes en cuanto sus filas están en la hoja de datos.
- Los identificadores de hojas y carpetas están cifrados en `assets/vault.js` con el usuario y la contraseña del portal.

## Cambiar el acceso o los documentos destacados
1. Prepara `config.json` fuera del repositorio.
2. `ECO_USER=... ECO_PASS=... node tools/cifrar-acceso.mjs config.json`
3. Sube `assets/vault.js`.

## Alcance de la protección
El control de acceso ocurre en el navegador. Su fortaleza depende de la contraseña, y cualquiera con un enlace directo de Drive puede abrir ese archivo mientras esté compartido "con el enlace".
