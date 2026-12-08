// Convierte las fotos originales (del móvil o de la cámara) en fotos ligeras para la web.
//
//   1. Copia las fotos originales (JPG, PNG, HEIC no) en la carpeta  web/fotos-originales/
//      con un nombre sencillo, sin espacios ni acentos:  medialuna.jpg, lemon-pie.jpg, portada.jpg…
//   2. Ejecuta:  npm run fotos
//   3. Aparecen en  public/img/productos/  como  medialuna.webp, lemon-pie.webp…
//   4. Escribe esa ruta en data/products.json →  "imagen": "/img/productos/medialuna.webp"
//      (y la de portada en data/site.json →  "imagenPortada": "/img/productos/portada.webp")
//
// Cada foto queda a 1200 px de ancho como máximo y suele pesar entre 40 y 150 KB.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const IN = path.join(__dirname, '..', 'fotos-originales');
const OUT = path.join(__dirname, '..', 'public', 'img', 'productos');
fs.mkdirSync(IN, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const files = fs.readdirSync(IN).filter((f) => /\.(jpe?g|png|webp|tiff?)$/i.test(f));
  if (!files.length) { console.log(`No hay fotos en ${IN}\nCopia ahí los originales (JPG o PNG) y vuelve a ejecutar: npm run fotos`); return; }
  for (const f of files) {
    const nombre = path.parse(f).name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const destino = path.join(OUT, nombre + '.webp');
    const info = await sharp(path.join(IN, f)).rotate().resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toFile(destino);
    console.log(`${f}  →  /img/productos/${nombre}.webp   ${info.width}×${info.height}, ${Math.round(info.size / 1024)} KB`);
  }
})().catch((e) => { console.error('Error:', e.message); process.exit(1); });
