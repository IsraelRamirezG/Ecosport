# Portal de socios · Eco Sport Club

Sitio estático (GitHub Pages) con cuatro secciones: avance del mes, cierre de mes, informes mensuales y reuniones de socios.

## Cómo funciona
- Los tableros leen en vivo las hojas de Google Sheets del club; no se guardan cifras en este repositorio.
- Los documentos se abren desde Google Drive. La sección "Carpeta en vivo" muestra lo que haya en cada carpeta.
- Los identificadores de hojas y carpetas están cifrados en `assets/vault.js` con el usuario y la contraseña del portal.

## Cambiar el acceso o los documentos destacados
1. Prepara `config.json` fuera del repositorio.
2. `ECO_USER=... ECO_PASS=... node tools/cifrar-acceso.mjs config.json`
3. Sube `assets/vault.js`.

## Alcance de la protección
El control de acceso ocurre en el navegador. Su fortaleza depende de la contraseña, y cualquiera con un enlace directo de Drive puede abrir ese archivo mientras esté compartido "con el enlace".
