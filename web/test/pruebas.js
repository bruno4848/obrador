// Pruebas automáticas de pedidos y pagos Redsys.  Uso:  npm test
// Arranca servidores temporales en otros puertos, con COPIAS de data/ y un almacén de pedidos temporal:
// no toca tus datos ni tus pedidos reales, y no contacta con Redsys (las notificaciones se firman aquí).
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
// Credenciales PÚBLICAS del entorno de pruebas de Redsys (documentación oficial). No son las tuyas.
const TEST = { code: '999008881', terminal: '1', key: 'sq7HjrUOBfKmC576ILgskD5srU870gJ7' };

let ok = 0, ko = 0;
const check = (name, cond, extra) => { if (cond) { ok++; console.log('  ✔ ' + name); } else { ko++; console.log('  ✘ ' + name + (extra !== undefined ? '  →  ' + JSON.stringify(extra) : '')); } };
const section = (t) => console.log('\n' + t);

// --- firma Redsys escrita aparte de lib/redsys.js, para contrastar una implementación con la otra ---
function firmar(merchantParamsB64, pedido, claveB64) {
  const datos = Buffer.alloc(Math.ceil(pedido.length / 8) * 8, 0); datos.write(pedido, 'utf8');
  const c = crypto.createCipheriv('des-ede3-cbc', Buffer.from(claveB64, 'base64'), Buffer.alloc(8, 0)); c.setAutoPadding(false);
  const claveOperacion = Buffer.concat([c.update(datos), c.final()]);
  return crypto.createHmac('sha256', claveOperacion).update(merchantParamsB64).digest('base64');
}
// Notificación como la envía Redsys: parámetros en base64 y firma en base64 «url-safe»
function notificacion(params, clave = TEST.key) {
  const mp = Buffer.from(JSON.stringify(params)).toString('base64');
  return { Ds_SignatureVersion: 'HMAC_SHA256_V1', Ds_MerchantParameters: mp, Ds_Signature: firmar(mp, params.Ds_Order, clave).replace(/\+/g, '-').replace(/\//g, '_') };
}

function tmpData(provisional) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oei-test-'));
  fs.mkdirSync(path.join(dir, 'data')); fs.mkdirSync(path.join(dir, 'storage'));
  const site = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'site.json'), 'utf8')); site.provisional = provisional;
  fs.writeFileSync(path.join(dir, 'data', 'site.json'), JSON.stringify(site));
  fs.copyFileSync(path.join(ROOT, 'data', 'products.json'), path.join(dir, 'data', 'products.json'));
  return dir;
}
async function arrancar(port, provisional, extraEnv) {
  const dir = tmpData(provisional);
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, PORT: String(port), BASE_URL: `http://localhost:${port}`, DATA_DIR: path.join(dir, 'data'), STORAGE_DIR: path.join(dir, 'storage'),
    ADMIN_USER: 'admin', ADMIN_PASSWORD: 'clave-de-prueba', REDSYS_ENV: 'test', REDSYS_MERCHANT_CODE: TEST.code, REDSYS_TERMINAL: TEST.terminal, REDSYS_SECRET_KEY: TEST.key, ...extraEnv };
  for (const k of Object.keys(env)) if (env[k] === null) env[k] = ''; // '' = variable sin definir (y evita que se lea del .env)
  const proc = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; proc.stdout.on('data', (d) => (log += d)); proc.stderr.on('data', (d) => (log += d));
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + '/healthz')).ok) break; } catch { /* aún no */ } await new Promise((r) => setTimeout(r, 100)); }
  let ip = 0;
  const j = async (method, url, body, headers) => {
    const r = await fetch(base + url, { method, headers: { 'X-Forwarded-For': `10.0.${(++ip >> 8) & 255}.${ip & 255}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined });
    const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data, headers: r.headers };
  };
  const notify = async (fields) => { const r = await fetch(base + '/api/redsys/notify', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields) }); return { status: r.status, text: await r.text() }; };
  return { base, j, notify, dir, log: () => log, stop: () => { proc.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

// próximo día abierto / cerrado según data/site.json (se calcula igual que el servidor: fecha de Madrid)
const site = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'site.json'), 'utf8'));
const catalogo = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'products.json'), 'utf8')).productos.filter((p) => p.disponible !== false);
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
const mas = (n) => { const d = new Date(hoy + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diaSemana = (ymd) => new Date(ymd + 'T12:00:00Z').getUTCDay();
const cerrados = site.recogida.diasCerrados;
let abierto, cerrado;
for (let n = site.recogida.diasMinimosAntelacion; n <= site.recogida.diasMaximos; n++) { const d = mas(n); if (cerrados.includes(diaSemana(d))) cerrado ??= d; else abierto ??= d; }
const [p1, p2] = catalogo;
const totalEsperado = Math.round(p1.precio * 100) * 2 + Math.round(p2.precio * 100) * 3;
const pedidoValido = () => ({
  items: [{ id: p1.id, qty: 2 }, { id: p2.id, qty: 3 }],
  cliente: { nombre: 'Cliente de Prueba', telefono: '+34 600 000 000', email: 'prueba@example.com' },
  recogida: { fecha: abierto, franja: site.recogida.franjas[0] }, notas: 'Pedido de prueba automática', aceptaCondiciones: true,
});

(async () => {
  // ================= 1. Web provisional: pagos bloqueados =================
  section('1. Modo provisional (como está ahora la web): los pagos deben estar bloqueados');
  let s = await arrancar(3191, true);
  try {
    let r = await s.j('GET', '/api/config');
    check('La web informa de que el pago está desactivado por datos provisionales', r.data.payments.enabled === false && r.data.payments.reason === 'provisional', r.data.payments);
    check('Los datos fiscales internos no se publican en /api/config', !('empresa' in r.data.site) && !('_LEEME' in r.data.site));
    r = await s.j('POST', '/api/orders', pedidoValido());
    const o = r.data;
    r = await s.j('POST', `/api/orders/${o.id}/pay`, { token: o.token, metodo: 'tarjeta' });
    check('Aunque se llame directamente al servidor, no entrega ningún formulario de pago (503)', r.status === 503 && !r.data.fields, r);
    r = await s.j('POST', `/api/orders/${o.id}/pay`, { token: o.token, metodo: 'bizum' });
    check('Tampoco para Bizum (503)', r.status === 503 && !r.data.fields, r.status);
  } finally { s.stop(); }

  section('2. Otras protecciones de configuración');
  s = await arrancar(3192, false, { REDSYS_MERCHANT_CODE: null, REDSYS_SECRET_KEY: null, ADMIN_PASSWORD: null });
  try {
    let r = await s.j('GET', '/api/config');
    check('Sin credenciales Redsys: pago desactivado (no_configurado)', r.data.payments.enabled === false && r.data.payments.reason === 'no_configurado', r.data.payments);
    r = await s.notify({ Ds_MerchantParameters: 'x', Ds_Signature: 'y' });
    check('Sin credenciales: la notificación se rechaza (503)', r.status === 503, r);
    r = await s.j('GET', '/admin');
    check('Sin ADMIN_PASSWORD: el panel queda desactivado (503), no abierto', r.status === 503, r.status);
  } finally { s.stop(); }
  for (const [nombre, extra] of [['Clave secreta mal copiada', { REDSYS_SECRET_KEY: 'esto-no-es-una-clave' }], ['Código de comercio con texto', { REDSYS_MERCHANT_CODE: '# Código de comercio (FUC)' }], ['Terminal no numérico', { REDSYS_TERMINAL: 'uno' }]]) {
    s = await arrancar(3195, false, extra);
    try { const r = await s.j('GET', '/api/config'); check(nombre + ': pago desactivado en vez de enviar al cliente a un error del banco', r.data.payments.enabled === false && r.data.payments.reason === 'no_configurado' && /Credenciales no válidas/.test(s.log()), r.data.payments); } finally { s.stop(); }
  }
  s = await arrancar(3193, false, { REDSYS_ENV: 'live' });
  try {
    const r = await s.j('GET', '/api/config');
    check('Entorno real (live) sin HTTPS: pago desactivado (sin_https)', r.data.payments.enabled === false && r.data.payments.reason === 'sin_https', r.data.payments);
  } finally { s.stop(); }

  // ================= 3. Web con pagos activos (entorno de pruebas) =================
  s = await arrancar(3194, false);
  try {
    section('3. Catálogo y páginas');
    let r = await s.j('GET', '/api/config');
    check('Con datos definitivos + credenciales: pago activo en entorno de pruebas', r.data.payments.enabled === true && r.data.payments.entorno === 'test', r.data.payments);
    r = await s.j('GET', '/api/products');
    check(`El catálogo devuelve ${catalogo.length} productos disponibles`, r.data.productos.length === catalogo.length, r.data.productos.length);
    for (const u of ['/', '/pedido', '/legal', '/css/styles.css', '/js/app.js', '/js/pedido.js', '/img/logo-420.webp', '/img/foto-pendiente.webp', '/healthz']) { r = await s.j('GET', u); check(`GET ${u} → 200`, r.status === 200, r.status); }
    r = await s.j('GET', '/pagina-que-no-existe'); check('Una página inexistente devuelve 404', r.status === 404, r.status);
    r = await s.j('GET', '/api/no-existe'); check('Una ruta de API inexistente devuelve 404 en JSON', r.status === 404 && r.data.error, r);
    r = await s.j('GET', '/server.js'); check('El código del servidor no es descargable', r.status === 404, r.status);
    r = await s.j('GET', '/data/site.json'); check('Los archivos de data/ no son descargables', r.status === 404, r.status);
    r = await s.j('GET', '/storage/orders.json'); check('El archivo de pedidos no es descargable', r.status === 404, r.status);
    r = await s.j('GET', '/.env'); check('El archivo .env no es descargable', r.status === 404, r.status);

    section('4. Validaciones al crear un pedido');
    const mal = async (nombre, cambio, esperado) => { const b = pedidoValido(); cambio(b); const x = await s.j('POST', '/api/orders', b); check(`${nombre} → rechazado`, x.status === 400 && (!esperado || x.data.error.includes(esperado)), x); };
    await mal('Carrito vacío', (b) => (b.items = []), 'vacío');
    await mal('Producto inexistente', (b) => (b.items = [{ id: 'no-existe', qty: 1 }]), 'disponible');
    await mal('Cantidad 0', (b) => (b.items[0].qty = 0));
    await mal('Cantidad negativa', (b) => (b.items[0].qty = -3));
    await mal('Cantidad 51 (máximo 50)', (b) => (b.items[0].qty = 51));
    await mal('Cantidad no numérica', (b) => (b.items[0].qty = 'muchas'));
    await mal('Línea de pedido nula', (b) => (b.items = [null]));
    await mal('Nombre vacío', (b) => (b.cliente.nombre = ' '), 'nombre');
    await mal('Teléfono no válido', (b) => (b.cliente.telefono = 'abc'), 'teléfono');
    await mal('Email no válido', (b) => (b.cliente.email = 'sin-arroba'), 'email');
    await mal('Sin aceptar condiciones', (b) => (b.aceptaCondiciones = false), 'aceptar');
    await mal('Fecha de hoy (sin antelación)', (b) => (b.recogida.fecha = hoy), 'fecha');
    await mal('Fecha pasada', (b) => (b.recogida.fecha = mas(-2)), 'fecha');
    await mal('Fecha demasiado lejana', (b) => (b.recogida.fecha = mas(site.recogida.diasMaximos + 5)), 'fecha');
    await mal('Fecha con formato raro', (b) => (b.recogida.fecha = '12/12/2026'), 'fecha');
    if (cerrado) await mal(`Día cerrado (${cerrado})`, (b) => (b.recogida.fecha = cerrado), 'cerrado');
    await mal('Franja inventada', (b) => (b.recogida.franja = '03:00 – 04:00'), 'franja');
    r = await s.j('POST', '/api/orders', '{esto no es json');
    check('JSON mal formado → 400 sin trazas internas', r.status === 400 && typeof r.data === 'object' && !JSON.stringify(r.data).includes('at '), r);

    const rafaga = []; for (let i = 0; i < 18; i++) rafaga.push((await s.j('POST', '/api/orders', { items: [] }, { 'X-Forwarded-For': '10.9.9.9' })).status);
    check('Límite anti-abuso: a partir de 15 pedidos por minuto desde el mismo origen → 429', rafaga.slice(0, 15).every((x) => x === 400) && rafaga.slice(15).every((x) => x === 429), rafaga);

    section('5. Pedido correcto y precios');
    const trampa = pedidoValido(); trampa.items = trampa.items.map((i) => ({ ...i, precio: 0.01, precioCents: 1 })); trampa.totalCents = 1; trampa.estado = 'pagado'; trampa.notas = '<script>alert(1)</script> sin nueces';
    r = await s.j('POST', '/api/orders', trampa);
    const pedido = r.data;
    check('Pedido válido → creado (201)', r.status === 201 && /^EI-[A-Z2-9]{6}$/.test(pedido.id), r);
    check(`El total lo calcula el servidor (${totalEsperado / 100} €), ignorando precios manipulados desde el navegador`, pedido.totalCents === totalEsperado, pedido.totalCents);
    const estado = async (o = pedido) => (await s.j('GET', `/api/orders/${o.id}/status?t=${encodeURIComponent(o.token)}`)).data.estado;
    check('Un pedido recién creado nace «pendiente_pago» (aunque el navegador envíe estado: pagado)', (await estado()) === 'pendiente_pago');
    r = await s.j('GET', `/api/orders/${pedido.id}/status?t=token-falso`); check('Consultar un pedido sin su clave secreta → 404', r.status === 404, r.status);
    r = await s.j('POST', `/api/orders/${pedido.id}/pay`, { token: 'token-falso', metodo: 'tarjeta' }); check('Iniciar pago sin la clave secreta del pedido → 404', r.status === 404, r.status);

    section('6. Formulario de pago firmado (lo que el navegador envía a Redsys)');
    r = await s.j('POST', `/api/orders/${pedido.id}/pay`, { token: pedido.token, metodo: 'tarjeta' });
    const pago = r.data, mp = JSON.parse(Buffer.from(pago.fields.Ds_MerchantParameters, 'base64').toString());
    check('Apunta a la pasarela de PRUEBAS de Redsys', pago.url === 'https://sis-t.redsys.es:25443/sis/realizarPago', pago.url);
    check('Versión de firma HMAC_SHA256_V1', pago.fields.Ds_SignatureVersion === 'HMAC_SHA256_V1');
    check('Importe en céntimos = total del pedido', mp.DS_MERCHANT_AMOUNT === String(totalEsperado), mp.DS_MERCHANT_AMOUNT);
    check('Moneda 978 (euro), operación 0 (pago), comercio y terminal correctos', mp.DS_MERCHANT_CURRENCY === '978' && mp.DS_MERCHANT_TRANSACTIONTYPE === '0' && mp.DS_MERCHANT_MERCHANTCODE === TEST.code && mp.DS_MERCHANT_TERMINAL === TEST.terminal, mp);
    check('Nº de pedido Redsys válido (4 dígitos + 8 alfanuméricos)', /^\d{4}[A-Z0-9]{8}$/.test(mp.DS_MERCHANT_ORDER), mp.DS_MERCHANT_ORDER);
    check('Método tarjeta → DS_MERCHANT_PAYMETHODS = C', mp.DS_MERCHANT_PAYMETHODS === 'C', mp.DS_MERCHANT_PAYMETHODS);
    check('URL de notificación y de retorno correctas', mp.DS_MERCHANT_MERCHANTURL === s.base + '/api/redsys/notify' && mp.DS_MERCHANT_URLOK.includes('/pedido?o=' + pedido.id) && mp.DS_MERCHANT_URLOK.endsWith('r=ok') && mp.DS_MERCHANT_URLKO.endsWith('r=ko'), mp);
    check('La firma coincide con la calculada por una implementación independiente', pago.fields.Ds_Signature === firmar(pago.fields.Ds_MerchantParameters, mp.DS_MERCHANT_ORDER, TEST.key));
    r = await s.j('POST', `/api/orders/${pedido.id}/pay`, { token: pedido.token, metodo: 'bizum' });
    const mpB = JSON.parse(Buffer.from(r.data.fields.Ds_MerchantParameters, 'base64').toString());
    check('Método Bizum → DS_MERCHANT_PAYMETHODS = z', mpB.DS_MERCHANT_PAYMETHODS === 'z', mpB.DS_MERCHANT_PAYMETHODS);
    check('Cada intento de pago usa un nº de pedido Redsys distinto', mpB.DS_MERCHANT_ORDER !== mp.DS_MERCHANT_ORDER);

    section('7. Notificación de Redsys: SOLO una notificación válida marca el pedido como pagado');
    const rsOrder = mp.DS_MERCHANT_ORDER;
    const buena = (extra) => ({ Ds_Date: '09%2F12%2F2026', Ds_Hour: '10%3A00', Ds_Amount: String(totalEsperado), Ds_Currency: '978', Ds_Order: rsOrder, Ds_MerchantCode: TEST.code, Ds_Terminal: '001', Ds_Response: '0000', Ds_TransactionType: '0', Ds_SecurePayment: '1', Ds_AuthorisationCode: '123456', ...extra });

    await fetch(`${s.base}/pedido?o=${pedido.id}&t=${encodeURIComponent(pedido.token)}&r=ok`);
    check('Abrir la página de retorno «r=ok» (sin notificación) NO marca el pedido como pagado', (await estado()) === 'pendiente_pago');

    r = await s.notify({}); check('Notificación vacía → rechazada (400)', r.status === 400, r);
    let n = notificacion(buena()); n.Ds_Signature = 'AAAA' + n.Ds_Signature.slice(4);
    r = await s.notify(n); check('a) FIRMA INVÁLIDA → rechazada (400)', r.status === 400 && r.text === 'KO', r);
    check('   …y el pedido sigue pendiente', (await estado()) === 'pendiente_pago');
    r = await s.notify(notificacion(buena(), crypto.randomBytes(24).toString('base64')));
    check('   Firmada con otra clave secreta (atacante) → rechazada (400)', r.status === 400, r);
    n = notificacion(buena()); n.Ds_MerchantParameters = Buffer.from(JSON.stringify(buena({ Ds_Amount: '1' }))).toString('base64');
    r = await s.notify(n); check('   Parámetros alterados tras firmar → rechazada (400)', r.status === 400, r);
    check('   …y el pedido sigue pendiente', (await estado()) === 'pendiente_pago');

    r = await s.notify(notificacion(buena({ Ds_Amount: '100' })));
    check('b) IMPORTE INCORRECTO (firma válida, 1,00 € en vez del total) → se recibe (200)…', r.status === 200, r);
    check('   …pero el pedido NO pasa a pagado', (await estado()) === 'pendiente_pago');
    r = await s.notify(notificacion(buena({ Ds_MerchantCode: '111111111' })));
    check('   Código de comercio distinto → el pedido NO pasa a pagado', r.status === 200 && (await estado()) === 'pendiente_pago', r);
    r = await s.notify(notificacion(buena({ Ds_Currency: '840' })));
    check('   Moneda distinta del euro → el pedido NO pasa a pagado', r.status === 200 && (await estado()) === 'pendiente_pago', r);

    for (const codigo of ['0190', '0184', '9915', '0101']) {
      r = await s.notify(notificacion(buena({ Ds_Response: codigo, Ds_AuthorisationCode: '++++++' })));
      check(`c) PAGO DENEGADO (Ds_Response ${codigo}) → el pedido NO pasa a pagado`, r.status === 200 && (await estado()) === 'pendiente_pago', r);
    }
    r = await s.notify(notificacion(buena({ Ds_Order: '9999ZZZZZZZZ' })));
    check('   Nº de pedido desconocido → 404', r.status === 404, r);

    r = await s.notify(notificacion(buena()));
    check('d) PAGO CORRECTO (firma válida, importe y comercio correctos, respuesta 0000) → aceptada (200)', r.status === 200 && r.text === 'OK', r);
    check('   …y AHORA el pedido pasa a «pagado»', (await estado()) === 'pagado');
    r = await s.notify(notificacion(buena()));
    check('   Notificación repetida → sigue pagado, sin duplicar', r.status === 200 && (await estado()) === 'pagado');
    r = await s.notify(notificacion(buena({ Ds_Response: '0190' })));
    check('   Una denegación posterior no «despaga» el pedido', (await estado()) === 'pagado');
    r = await s.j('POST', `/api/orders/${pedido.id}/pay`, { token: pedido.token, metodo: 'tarjeta' });
    check('   No se puede volver a pagar un pedido ya pagado (409)', r.status === 409, r.status);

    section('8. Panel /admin');
    const auth = (u, p) => ({ Authorization: 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64') });
    r = await s.j('GET', '/admin'); check('Sin credenciales → 401', r.status === 401, r.status);
    r = await s.j('GET', '/api/admin/orders'); check('La lista de pedidos sin credenciales → 401', r.status === 401, r.status);
    r = await s.j('GET', '/admin.js'); check('El script del panel sin credenciales → 401', r.status === 401, r.status);
    r = await s.j('GET', '/api/admin/orders', null, auth('admin', 'incorrecta')); check('Contraseña incorrecta → 401', r.status === 401, r.status);
    r = await s.j('GET', '/admin', null, auth('admin', 'clave-de-prueba')); check('Con credenciales → 200', r.status === 200 && String(r.data).includes('Pedidos web'), r.status);
    r = await s.j('GET', '/api/admin/orders', null, auth('admin', 'clave-de-prueba'));
    const enPanel = r.data.orders.find((o) => o.id === pedido.id);
    check('El pedido aparece como PAGADO, con importe, método y autorización', enPanel && enPanel.estado === 'pagado' && enPanel.pago.importeCents === totalEsperado && enPanel.pago.autorizacion === '123456' && enPanel.pago.metodo === 'tarjeta', enPanel && enPanel.pago);
    check('El panel no expone las claves secretas de los pedidos', r.data.orders.every((o) => !('token' in o)));
    check('Texto con < > en notas/nombre se guarda neutralizado', !JSON.stringify(r.data).includes('<'));

    section('9. Cabeceras');
    r = await s.j('GET', '/', null, { 'Accept-Encoding': 'gzip' });
    check('Cabeceras de seguridad (CSP, nosniff)', (r.headers.get('content-security-policy') || '').includes("script-src 'self'") && r.headers.get('x-content-type-options') === 'nosniff');
    check('La portada se sirve comprimida', ['gzip', 'br'].includes(r.headers.get('content-encoding')), r.headers.get('content-encoding'));
  } finally { s.stop(); }

  console.log(`\n${ok} pruebas correctas, ${ko} fallidas`);
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
