// Integración Redsys (redirección, firma HMAC_SHA256_V1). Sin dependencias externas.
const crypto = require('crypto');

const URLS = {
  test: 'https://sis-t.redsys.es:25443/sis/realizarPago',
  live: 'https://sis.redsys.es/sis/realizarPago',
};

const b64 = (o) => Buffer.from(JSON.stringify(o), 'utf8').toString('base64');
const fromB64 = (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
const urlSafe = (s) => String(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Clave de operación: 3DES-CBC (IV a ceros, sin padding automático) del nº de pedido relleno con ceros a múltiplo de 8
function deriveKey(secretB64, order) {
  const key = Buffer.from(secretB64, 'base64');
  if (key.length !== 24) throw new Error('La clave secreta de Redsys no es válida (debe decodificar a 24 bytes).');
  const cipher = crypto.createCipheriv('des-ede3-cbc', key, Buffer.alloc(8, 0));
  cipher.setAutoPadding(false);
  const o = Buffer.from(order, 'utf8');
  const data = Buffer.concat([o, Buffer.alloc((8 - (o.length % 8)) % 8, 0)]);
  return Buffer.concat([cipher.update(data), cipher.final()]);
}

function sign(merchantParametersB64, order, secretB64) {
  return crypto.createHmac('sha256', deriveKey(secretB64, order)).update(merchantParametersB64).digest('base64');
}

// Construye los campos del formulario que se envía a Redsys
function buildPayment({ cfg, order, amountCents, method, description, urls, holder }) {
  const params = {
    DS_MERCHANT_AMOUNT: String(amountCents),
    DS_MERCHANT_ORDER: order,
    DS_MERCHANT_MERCHANTCODE: cfg.merchantCode,
    DS_MERCHANT_CURRENCY: '978',
    DS_MERCHANT_TRANSACTIONTYPE: '0',
    DS_MERCHANT_TERMINAL: String(cfg.terminal),
    DS_MERCHANT_MERCHANTURL: urls.notify,
    DS_MERCHANT_URLOK: urls.ok,
    DS_MERCHANT_URLKO: urls.ko,
    DS_MERCHANT_MERCHANTNAME: cfg.merchantName,
    DS_MERCHANT_CONSUMERLANGUAGE: '001',
    DS_MERCHANT_PRODUCTDESCRIPTION: String(description).slice(0, 125),
    DS_MERCHANT_TITULAR: String(holder || '').slice(0, 60),
    // 'z' = Bizum; 'C' = tarjeta
    DS_MERCHANT_PAYMETHODS: method === 'bizum' ? 'z' : 'C',
  };
  const mp = b64(params);
  return {
    url: URLS[cfg.env] || URLS.test,
    fields: { Ds_SignatureVersion: 'HMAC_SHA256_V1', Ds_MerchantParameters: mp, Ds_Signature: sign(mp, order, cfg.secretKey) },
  };
}

// Verifica y decodifica la notificación que Redsys envía al servidor
function verifyNotification(body, secretB64) {
  const mp = body && body.Ds_MerchantParameters, sig = body && body.Ds_Signature;
  if (!mp || !sig) return { ok: false, reason: 'faltan campos' };
  let params;
  try { params = JSON.parse(fromB64(mp)); } catch { return { ok: false, reason: 'parámetros ilegibles' }; }
  const order = params.Ds_Order || params.DS_ORDER;
  if (!order) return { ok: false, reason: 'sin Ds_Order' };
  let expected;
  try { expected = urlSafe(sign(mp, order, secretB64)); } catch (e) { return { ok: false, reason: e.message }; }
  const a = Buffer.from(expected), b = Buffer.from(urlSafe(sig));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, reason: 'firma inválida' };
  const g = (k) => { const v = params['Ds_' + k] ?? params['DS_' + k.toUpperCase()]; if (v == null) return v; try { return decodeURIComponent(String(v).replace(/\+/g, ' ')); } catch { return String(v); } };
  return {
    ok: true,
    order,
    amount: Number(g('Amount')),
    currency: g('Currency'),
    merchantCode: g('MerchantCode'),
    terminal: g('Terminal'),
    response: g('Response'),
    transactionType: g('TransactionType'),
    authCode: g('AuthorisationCode'),
    raw: params,
  };
}

// Resultado autorizado: Ds_Response entre 0000 y 0099 (operación de pago)
const isAuthorised = (response) => /^\d{1,4}$/.test(String(response)) && Number(response) <= 99;

module.exports = { URLS, buildPayment, verifyNotification, isAuthorised, sign, deriveKey, b64 };
