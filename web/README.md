# Obrador El Indio · web con pedidos y pago online

Web de una sola página (catálogo, carrito, pedido con recogida en el obrador) con servidor Node/Express
y pago por Redsys (tarjeta Visa/Mastercard y Bizum). Sin base de datos: los pedidos se guardan en un archivo JSON.

## Arrancar en tu ordenador

```
npm install
copy .env.example .env      (en Mac/Linux: cp .env.example .env)
npm start                   → http://localhost:3000
npm test                    → 93 pruebas automáticas de pedidos y pagos (no toca tus datos)
```

Necesita Node 20 o superior.

## Carpetas

| Ruta | Qué es |
|---|---|
| `data/site.json` | Datos del negocio: WhatsApp, Instagram, Glovo, dirección, horario, días cerrados, franjas de recogida, foto de portada, y el interruptor `provisional` |
| `data/products.json` | Catálogo: categorías, productos, descripciones, **precios**, fotos |
| `public/` | Lo que ve el cliente: `index.html`, `pedido.html` (confirmación), `legal.html`, `css/`, `js/`, `fonts/`, `img/` |
| `public/img/productos/` | **Aquí van las fotos reales** de los productos |
| `private/` | Panel `/admin` (solo con contraseña) |
| `server.js` | Servidor: API de pedidos, pagos, panel |
| `lib/redsys.js` | Firma y verificación de Redsys |
| `storage/orders.json` | Pedidos recibidos (se crea solo; no se sube a GitHub) |
| `test/pruebas.js` | Pruebas automáticas |
| `tools/` | `optimizar-fotos.js` (reduce fotos), `logos.js` (cómo se generaron los logos), `originales/` (SVG pesados que ya no se sirven) |

## Qué editar (sin tocar código)

Los cambios en `data/*.json` se ven al recargar la página, sin reiniciar el servidor.
Cuidado con las comas y las comillas: si el JSON queda mal escrito, la web no carga los productos.

**Productos y precios** (`data/products.json`), un bloque por producto:

```json
{ "id": "medialuna-manteca", "categoria": "facturas", "nombre": "Medialuna de manteca",
  "descripcion": "Hojaldrada…", "precio": 1.3, "imagen": "/img/productos/medialuna.webp", "disponible": true }
```

- `precio`: en euros, con punto decimal (`1.3` = 1,30 €). Es el precio que se cobra.
- `imagen`: ruta de la foto; vacío = foto provisional.
- `disponible: false` oculta el producto sin borrarlo.
- `id`: único, sin espacios ni acentos. No lo cambies después de publicar.
- `categoria`: uno de los `id` de la lista `categorias` (el orden de esa lista es el orden en la web).

**Fotos**: copia los originales en `fotos-originales/` y ejecuta `npm run fotos`. Las deja en
`public/img/productos/` en formato WebP ligero y te dice la ruta que hay que poner en `imagen`.

**Datos del negocio** (`data/site.json`): `whatsapp` va sin `+` ni espacios (`34600111222`);
`recogida.diasCerrados` usa 0 = domingo … 6 = sábado.

**Interruptor `provisional`**: mientras sea `true` se muestra el aviso «web en construcción», los sellos
«precio provisional» y **los pagos online están bloqueados** (también en el servidor). Ponlo en `false`
solo cuando precios, textos y datos sean definitivos.

## Pagos (Redsys: tarjeta + Bizum)

Hay que contratar con tu banco un **TPV Virtual Redsys** (modalidad «redirección», firma HMAC SHA-256)
y pedir que **activen Bizum** en ese mismo comercio. Te darán, para pruebas y para real:

| Dato | Variable |
|---|---|
| Código de comercio (FUC), 9 cifras | `REDSYS_MERCHANT_CODE` |
| Número de terminal | `REDSYS_TERMINAL` |
| Clave secreta SHA-256 | `REDSYS_SECRET_KEY` |

Los pagos solo se activan si se cumplen las tres cosas: `provisional: false`, credenciales válidas y,
con `REDSYS_ENV=live`, una `BASE_URL` con https.

Un pedido pasa a «pagado» **únicamente** cuando Redsys llama a `BASE_URL/api/redsys/notify` con firma válida,
importe, moneda y comercio correctos y respuesta autorizada (0000–0099). La página de retorno del
navegador nunca confirma nada por sí sola.

Orden recomendado: `REDSYS_ENV=test` con las credenciales de pruebas → pagos de prueba completos en la web
publicada → pedir al banco el paso a producción → `REDSYS_ENV=live` con la clave real.

## Publicar

Requisitos del hosting: Node 20+ (o Docker), HTTPS y un **disco persistente** para los pedidos.

Variables de entorno: las de `.env.example`. En Render/Railway se escriben en su panel, no en un archivo.

- **Render**: sube el proyecto a GitHub → New → Blueprint → elige el repositorio (usa `render.yaml`, en la raíz del repositorio: Docker,
  disco de 1 GB en `/data`, comprobación `/healthz`). Rellena las variables que pide. El plan gratuito no vale:
  se duerme (la primera visita tarda casi un minuto) y no tiene disco.
- **Railway**: New Project → Deploy from GitHub (detecta el `Dockerfile`) → añade un Volume montado en `/data`
  → escribe las variables → genera el dominio.
- **VPS** (con Docker instalado):
  ```
  docker build -t obrador-el-indio .
  docker run -d --name obrador --restart unless-stopped -p 127.0.0.1:3000:3000 \
    --env-file .env -v obrador-pedidos:/data obrador-el-indio
  ```
  y delante un proxy con HTTPS (Caddy o Nginx) que reenvíe el dominio a `127.0.0.1:3000`.
  El servidor confía en la cabecera `X-Forwarded-For` de **un** proxy: no lo expongas directo a internet.

Después: apunta el dominio, pon `BASE_URL` con ese dominio, y en el panel de Redsys/banco no hace falta
configurar la URL de notificación (la web la envía en cada pago).

Copia de seguridad: descarga de vez en cuando `orders.json` del disco `/data`.

## Antes de publicar

- [ ] Datos reales en `data/site.json` y `data/products.json`, fotos reales, y `provisional: false`
- [ ] `public/legal.html` completado y revisado por un asesor (datos fiscales, desistimiento, alérgenos, privacidad)
- [ ] Licencia comercial de la fuente del logo (ver abajo)
- [ ] `ADMIN_PASSWORD` larga y `BASE_URL` definitiva
- [ ] Pagos probados en `REDSYS_ENV=test` en la web ya publicada

## Tipografías y licencias

- **Logo**: «EL INDIO» usa la fuente **Danger Zone Warning** (imagex-fonts.com), gratuita solo para uso personal.
  Para uso comercial hay que pedir permiso o licencia a su autor **antes de publicar**. Los logos están en
  `../logos/`; en la web se sirven como WebP (`public/img/logo-*.webp`), generados a partir de los SVG.
- **Títulos**: Permanent Marker. **Textos y botones**: Barlow y Barlow Condensed. Ambas son fuentes libres de
  Google Fonts, alojadas en `public/fonts/` (no se carga nada de Google).

## Limitaciones conocidas

- La web no envía emails: ni al cliente ni al obrador. Los pedidos pagados se consultan en `/admin`
  (se actualiza solo cada 30 s).
- Los pedidos que no llegan a pagarse quedan guardados como «pendiente de pago» con los datos del cliente.
- Pensada para un único servidor (el archivo de pedidos no admite varias instancias a la vez).
