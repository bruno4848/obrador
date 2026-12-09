// Obrador El Indio · servidor web + pedidos + pagos Redsys
const express = require('express');
const compression = require('compression');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const redsys = require('./lib/redsys');

// ---- .env mínimo (sin dependencias) ----
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || m[1] in process.env) continue;
    const q = m[2].match(/^(["'])(.*)\1$/); // entre comillas: tal cual; sin comillas: se quita un comentario « # …» al final
    process.env[m[1]] = q ? q[2] : m[2].replace(/(^|\s+)#.*$/, '');
  }
} catch { /* sin .env */ }

const env = process.env;
const PORT = Number(env.PORT) || 3000;
const BASE_URL = (env.BASE_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
const STORAGE = path.resolve(env.STORAGE_DIR || path.join(__dirname, 'storage'));
const ORDERS_FILE = path.join(STORAGE, 'orders.json');
fs.mkdirSync(STORAGE, { recursive: true });

const rs = {
  env: env.REDSYS_ENV === 'live' ? 'live' : 'test',
  merchantCode: env.REDSYS_MERCHANT_CODE || '',
  terminal: env.REDSYS_TERMINAL || '1',
  secretKey: env.REDSYS_SECRET_KEY || '',
  merchantName: env.REDSYS_MERCHANT_NAME || 'Obrador El Indio',
};
// Credenciales mal copiadas = pagos desactivados (mejor que enviar al cliente a una pantalla de error del banco)
let redsysError = '';
if (rs.merchantCode || rs.secretKey) {
  if (!/^\d{1,9}$/.test(rs.merchantCode)) redsysError = 'REDSYS_MERCHANT_CODE debe ser el código de comercio (FUC), solo números';
  else if (!/^\d{1,3}$/.test(rs.terminal)) redsysError = 'REDSYS_TERMINAL debe ser un número (normalmente 1)';
  else { try { redsys.deriveKey(rs.secretKey, '000000000000'); } catch (e) { redsysError = 'REDSYS_SECRET_KEY: ' + e.message; } }
}
const redsysConfigured = Boolean(rs.merchantCode && rs.secretKey && !redsysError);

// ---- datos editables ----
const DATA = path.resolve(env.DATA_DIR || path.join(__dirname, 'data')); // DATA_DIR solo se usa en las pruebas automáticas
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
const getSite = () => readJson('site.json');
const getCatalog = () => readJson('products.json');
const cents = (eur) => Math.round(Number(eur) * 100);

// ---- almacén de pedidos (JSON con escritura atómica) ----
function readStore() { try { return JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf8')); } catch { return { seq: 0, orders: [] }; } }
function writeStore(s) { const tmp = ORDERS_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(s, null, 2)); fs.renameSync(tmp, ORDERS_FILE); }

// ---- utilidades ----
const rand = (alphabet, n) => Array.from(crypto.randomBytes(n), (b) => alphabet[b % alphabet.length]).join('');
const publicId = () => 'EI-' + rand('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6);
const token = () => crypto.randomBytes(18).toString('base64url');
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max);
const madridToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()); // YYYY-MM-DD
const addDays = (ymd, n) => { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

function paymentsStatus() {
  const site = getSite();
  if (site.provisional) return { enabled: false, reason: 'provisional' };
  if (!redsysConfigured) return { enabled: false, reason: 'no_configurado' };
  if (rs.env === 'live' && !/^https:\/\//.test(BASE_URL)) return { enabled: false, reason: 'sin_https' };
  return { enabled: true, entorno: rs.env, metodos: ['tarjeta', 'bizum'] };
}

// ---- limitador simple en memoria ----
const hits = new Map();
function limit(max, windowMs) {
  return (req, res, next) => {
    const k = req.ip + req.path, now = Date.now(), arr = (hits.get(k) || []).filter((t) => now - t < windowMs);
    arr.push(now); hits.set(k, arr);
    if (arr.length > max) return res.status(429).json({ error: 'Demasiadas peticiones. Inténtalo de nuevo en un minuto.' });
    next();
  };
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (!v.some((t) => now - t < 120000)) hits.delete(k); }, 60000).unref();

// ---- app ----
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(compression());
app.get('/healthz', (req, res) => res.type('text').send('ok'));
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; connect-src 'self'; frame-src https://www.google.com https://www.google.es; form-action 'self' https://sis.redsys.es https://sis-t.redsys.es:25443; base-uri 'self'; object-src 'none'; frame-ancestors 'self'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
  });
  next();
});
app.use(express.json({ limit: '50kb' }));
app.use(express.urlencoded({ extended: false, limit: '50kb' }));

// --- API pública ---
app.get('/api/config', (req, res) => {
  const s = getSite();
  const { empresa, _LEEME, ...pub } = s;
  res.json({ site: pub, payments: paymentsStatus() });
});
app.get('/api/products', (req, res) => {
  const c = getCatalog();
  const productos = c.productos.filter((p) => p.disponible !== false).map(({ id, categoria, nombre, descripcion, precio, imagen }) => ({ id, categoria, nombre, descripcion, precio, imagen }));
  const usadas = new Set(productos.map((p) => p.categoria));
  res.json({ categorias: c.categorias.filter((x) => usadas.has(x.id)), productos });
});
// Carta informativa (data/carta.json): solo se muestra; los pedidos usan products.json
app.get('/api/carta', (req, res) => {
  try { const { categorias, productos } = readJson('carta.json'); res.json({ categorias, productos }); }
  catch { res.status(404).json({ error: 'Carta no disponible' }); }
});

// Crear pedido (precios SIEMPRE desde el catálogo del servidor)
app.post('/api/orders', limit(15, 60000), (req, res) => {
  const site = getSite(), catalog = getCatalog(), b = req.body || {};
  const byId = new Map(catalog.productos.filter((p) => p.disponible !== false).map((p) => [p.id, p]));
  const items = [];
  for (const it of Array.isArray(b.items) ? b.items.slice(0, 60) : []) {
    const p = byId.get(String(it && it.id)); const qty = Math.floor(Number(it && it.qty));
    if (!p || !(qty >= 1 && qty <= 50)) return res.status(400).json({ error: 'Alguno de los productos ya no está disponible. Revisa tu pedido.' });
    items.push({ id: p.id, nombre: p.nombre, precioCents: cents(p.precio), qty });
  }
  if (!items.length) return res.status(400).json({ error: 'Tu pedido está vacío.' });
  const c = b.cliente || {}, r = b.recogida || {};
  const cliente = { nombre: clean(c.nombre, 80), telefono: clean(c.telefono, 25), email: clean(c.email, 120) };
  if (cliente.nombre.length < 2) return res.status(400).json({ error: 'Indica tu nombre.' });
  if (!/^[+\d][\d\s().-]{7,}$/.test(cliente.telefono)) return res.status(400).json({ error: 'Indica un teléfono válido.' });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cliente.email)) return res.status(400).json({ error: 'Indica un email válido.' });
  if (b.aceptaCondiciones !== true) return res.status(400).json({ error: 'Debes aceptar el aviso legal y la política de privacidad.' });
  const rc = site.recogida, fecha = clean(r.fecha, 10), franja = clean(r.franja, 30);
  const minD = addDays(madridToday(), rc.diasMinimosAntelacion), maxD = addDays(madridToday(), rc.diasMaximos);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha < minD || fecha > maxD) return res.status(400).json({ error: 'Elige una fecha de recogida válida.' });
  if (rc.diasCerrados.includes(new Date(fecha + 'T12:00:00Z').getUTCDay())) return res.status(400).json({ error: 'Ese día el obrador está cerrado. Elige otra fecha.' });
  if (!rc.franjas.includes(franja)) return res.status(400).json({ error: 'Elige una franja de recogida.' });

  const store = readStore(); store.seq += 1;
  const order = {
    id: publicId(), token: token(), seq: store.seq, creado: new Date().toISOString(), estado: 'pendiente_pago',
    items, totalCents: items.reduce((a, i) => a + i.precioCents * i.qty, 0),
    cliente, recogida: { fecha, franja }, notas: clean(b.notas, 300), provisional: Boolean(site.provisional), intentos: [],
  };
  store.orders.push(order); writeStore(store);
  res.status(201).json({ id: order.id, token: order.token, totalCents: order.totalCents });
});

// Iniciar pago: devuelve los campos firmados que el navegador envía a Redsys
app.post('/api/orders/:id/pay', limit(15, 60000), (req, res) => {
  const ps = paymentsStatus();
  if (!ps.enabled) return res.status(503).json({ error: 'El pago online todavía no está activo. Puedes enviar tu pedido por WhatsApp.', reason: ps.reason });
  const method = req.body && req.body.metodo === 'bizum' ? 'bizum' : 'tarjeta';
  const store = readStore(), order = store.orders.find((o) => o.id === req.params.id);
  if (!order || !safeEq(order.token, (req.body && req.body.token) || '')) return res.status(404).json({ error: 'Pedido no encontrado.' });
  if (order.estado !== 'pendiente_pago') return res.status(409).json({ error: 'Este pedido ya está pagado.' });
  // Nº de pedido Redsys: 4 dígitos + 8 alfanuméricos; cada intento usa uno nuevo
  const rsOrder = String((store.seq * 7 + order.intentos.length) % 10000).padStart(4, '0') + rand('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 8);
  order.intentos.push({ redsysOrder: rsOrder, metodo: method, importeCents: order.totalCents, fecha: new Date().toISOString() });
  writeStore(store);
  const q = `o=${encodeURIComponent(order.id)}&t=${encodeURIComponent(order.token)}`;
  try {
    const p = redsys.buildPayment({
      cfg: rs, order: rsOrder, amountCents: order.totalCents, method,
      description: `Pedido ${order.id} - ${rs.merchantName}`, holder: order.cliente.nombre,
      urls: { notify: `${BASE_URL}/api/redsys/notify`, ok: `${BASE_URL}/pedido?${q}&r=ok`, ko: `${BASE_URL}/pedido?${q}&r=ko` },
    });
    res.json(p);
  } catch (e) { console.error('[redsys] error al firmar:', e.message); res.status(500).json({ error: 'No se pudo preparar el pago.' }); }
});

// Notificación servidor→servidor de Redsys: ÚNICO punto que marca un pedido como pagado
app.post('/api/redsys/notify', (req, res) => {
  if (!redsysConfigured) return res.status(503).send('NO CONFIG');
  const v = redsys.verifyNotification(req.body, rs.secretKey);
  if (!v.ok) { console.warn('[redsys] notificación rechazada:', v.reason); return res.status(400).send('KO'); }
  const store = readStore();
  const order = store.orders.find((o) => o.intentos.some((i) => i.redsysOrder === v.order));
  if (!order) { console.warn('[redsys] pedido desconocido', v.order); return res.status(404).send('KO'); }
  const intento = order.intentos.find((i) => i.redsysOrder === v.order);
  intento.respuesta = v.response; intento.recibido = new Date().toISOString();
  const coincide = v.amount === intento.importeCents && v.currency === '978' && v.merchantCode === rs.merchantCode;
  if (redsys.isAuthorised(v.response) && coincide) {
    if (order.estado === 'pagado' && order.pago.redsysOrder !== v.order) console.error('[redsys] ¡SEGUNDO COBRO autorizado para un pedido ya pagado! Revisar y devolver:', order.id, v.order);
    if (order.estado !== 'pagado') { order.estado = 'pagado'; order.pagadoEn = new Date().toISOString(); order.pago = { metodo: intento.metodo, redsysOrder: v.order, autorizacion: v.authCode || null, importeCents: v.amount }; }
  } else if (redsys.isAuthorised(v.response) && !coincide) {
    console.error('[redsys] ¡importe/comercio no coincide!', v.order, v.amount, intento.importeCents);
  }
  writeStore(store);
  res.status(200).send('OK');
});

// Estado del pedido para la página de confirmación (requiere el token secreto)
app.get('/api/orders/:id/status', limit(60, 60000), (req, res) => {
  const order = readStore().orders.find((o) => o.id === req.params.id);
  if (!order || !safeEq(order.token, String(req.query.t || ''))) return res.status(404).json({ error: 'Pedido no encontrado.' });
  res.json({ id: order.id, estado: order.estado, totalCents: order.totalCents, items: order.items, recogida: order.recogida, nombre: order.cliente.nombre });
});

// --- Administración (protegida con usuario y contraseña) ---
function adminAuth(req, res, next) {
  if (!env.ADMIN_PASSWORD) return res.status(503).type('text').send('Panel desactivado: define ADMIN_PASSWORD en el entorno (.env).');
  const h = req.headers.authorization || '';
  const [u, ...rest] = Buffer.from(h.replace(/^Basic /, ''), 'base64').toString().split(':');
  if (h.startsWith('Basic ') && safeEq(u, env.ADMIN_USER || 'admin') && safeEq(rest.join(':'), env.ADMIN_PASSWORD)) return next();
  res.set('WWW-Authenticate', 'Basic realm="Obrador El Indio - pedidos"').status(401).send('Acceso restringido');
}
app.use(['/admin', '/admin.js', '/api/admin'], limit(40, 60000));
app.get('/api/admin/orders', adminAuth, (req, res) => {
  const orders = readStore().orders.slice().reverse().map(({ token, ...o }) => o);
  res.json({ orders });
});
app.get('/admin', adminAuth, (req, res) => res.sendFile(path.join(__dirname, 'private', 'admin.html')));
app.get('/admin.js', adminAuth, (req, res) => res.sendFile(path.join(__dirname, 'private', 'admin.js')));

// --- estáticos ---
// Portada: la imagen para compartir (WhatsApp, Instagram…) necesita URL absoluta
const sendIndex = (res, status = 200) => {
  const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8')
    .replace('content="/img/og-image.png"', `content="${BASE_URL}/img/og-image.png"`)
    .replace('<meta property="og:type"', `<meta property="og:url" content="${BASE_URL}/">\n<meta property="og:type"`);
  res.status(status).set('Cache-Control', 'no-cache').type('html').send(html);
};
app.get(['/', '/index.html'], (req, res) => sendIndex(res));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'], maxAge: '1h', setHeaders: (res, p) => {
  if (/\.(woff2|svg|png|jpe?g|webp|avif)$/i.test(p)) res.set('Cache-Control', 'public, max-age=604800');
  else if (/\.html$/.test(p)) res.set('Cache-Control', 'no-cache');
} }));
app.use('/api', (req, res) => res.status(404).json({ error: 'No encontrado' }));
app.use((req, res) => sendIndex(res, 404));
// errores (p. ej. JSON mal formado): respuesta corta, sin trazas
app.use((err, req, res, next) => {
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error('[error]', err);
  res.status(status).json({ error: status === 500 ? 'Error interno.' : 'Petición no válida.' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    const ps = paymentsStatus();
    console.log(`Obrador El Indio en ${BASE_URL}`);
    console.log(ps.enabled ? `Pagos Redsys ACTIVOS (entorno ${rs.env === 'live' ? 'REAL: se cobra de verdad' : 'de pruebas: no se cobra'})` : `Pagos online DESACTIVADOS (${ps.reason})`);
    if (redsysError) console.error(`[redsys] Credenciales no válidas → ${redsysError}`);
    if (!env.ADMIN_PASSWORD) console.warn('Panel /admin desactivado: falta ADMIN_PASSWORD');
  });
}
module.exports = app;
