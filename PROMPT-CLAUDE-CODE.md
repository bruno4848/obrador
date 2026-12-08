Eres un desarrollador web senior. En esta carpeta tienes el proyecto de la web de OBRADOR EL INDIO (pastelería argentina), ya construido por otra sesión de Claude:

- `web/`: proyecto Node (Express). Lee `web/README.md` y `web/server.js` primero.
- `logos/`: logos definitivos (SVG, PNG, JPG, PDF). La web usa el bloque (C) en cabecera y portada, y las reglas (D) en blanco en el footer.

TU TAREA
1. Entra en `web/`, ejecuta `npm install` y `npm start`. Comprueba que arranca en http://localhost:3000 y revisa la web en móvil (390 px) y escritorio. Corrige cualquier error que encuentres.
2. Explícame, en español y paso a paso, cómo funciona todo: estructura de carpetas, cómo edito productos y precios (`data/products.json`), datos del negocio (`data/site.json`), el flujo de pedido (carrito → datos → pago → confirmación) y el panel `/admin`.
3. Explícame cómo funciona la pasarela de pago Redsys (tarjeta Visa/Mastercard + Bizum) en `web/lib/redsys.js` y `web/server.js`: firma, formulario de pago, notificación servidor a servidor y por qué un pedido solo pasa a «pagado» cuando el pago está verificado. Dime exactamente qué tengo que contratar y qué credenciales darte (código de comercio, terminal, clave secreta SHA-256) y cómo probarlo en el entorno de pruebas de Redsys antes de cobrar de verdad.
4. Prueba todo: botones, enlaces, navegación, carrito, validaciones del pedido y el flujo de pago con una notificación de Redsys firmada de prueba (firma inválida, importe incorrecto, pago denegado y pago correcto). No simules pagos ni dejes botones que parezcan funcionar sin integración real.
5. Prepáralo para publicar: dime las opciones de hosting con Node (Render, Railway, VPS), qué variables de entorno poner (`.env.example`), y deja un `Dockerfile` o instrucciones de despliegue. El enlace final irá en la biografía de Instagram, así que debe ir rápido en móvil.

REGLAS
- Mantén la estética actual: fondos blancos con textura de papel, trazos rojos y negros, tipografía rockera solo en títulos, textos y botones muy legibles, botones rojos, footer negro.
- Los datos (precios, textos, WhatsApp, dirección, fotos) son PROVISIONALES. Mientras `"provisional": true` en `data/site.json`, los pagos online están bloqueados a propósito. No inventes datos definitivos: pídemelos.
- Las fotos de productos son placeholders: dime dónde subir las reales (`public/img/productos/`).
- Licencias: la fuente Danger Zone Warning del logo es gratis solo para uso personal; recuérdame pedir permiso a su autor (imagex-fonts.com) antes de publicar con fines comerciales. `public/legal.html` es un borrador a revisar con un asesor.
- Cuando termines cada paso, resúmeme en pocas líneas qué has hecho y qué me falta aportar.
