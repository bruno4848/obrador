/* Obrador El Indio · tienda: catálogo, carrito, pedido y pago */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const eur = (n) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(n);
  const eurC = (c) => eur(c / 100);

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) { if (k == null || k === false) continue; e.append(k.nodeType ? k : document.createTextNode(k)); }
    return e;
  }

  const S = { site: null, pay: null, cats: [], prods: [], cart: {}, step: 1, form: {}, busy: false, error: '' };
  const KEY = 'oei_cart_v1';
  try { S.cart = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { S.cart = {}; }
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(S.cart)); } catch { /* sin almacenamiento */ } };

  const getJSON = async (url) => { const r = await fetch(url, { headers: { Accept: 'application/json' } }); if (!r.ok) throw new Error(); return r.json(); };
  async function postJSON(url, body) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(data.error || 'No se pudo completar la operación.'); e.data = data; throw e; }
    return data;
  }

  // ---------- carrito ----------
  const prodById = (id) => S.prods.find((p) => p.id === id);
  const lines = () => Object.entries(S.cart).map(([id, qty]) => ({ p: prodById(id), qty })).filter((l) => l.p && l.qty > 0);
  const count = () => lines().reduce((a, l) => a + l.qty, 0);
  const total = () => lines().reduce((a, l) => a + Math.round(l.p.precio * 100) * l.qty, 0) / 100;
  function setQty(id, q) {
    q = Math.max(0, Math.min(50, q));
    if (q) S.cart[id] = q; else delete S.cart[id];
    persist(); refresh();
  }

  // ---------- pintar ----------
  function refresh() {
    const n = count(), t = total();
    const badge = $('#badge'); badge.hidden = !n; badge.textContent = n;
    $('#abrir-n').textContent = n ? `(${n})` : '';
    const barra = $('#barra'); barra.hidden = !n || $('#cajon').open; $('#barra-n').textContent = n; $('#barra-t').textContent = eur(t);
    document.querySelectorAll('[data-acc]').forEach((box) => paintAction(box, box.dataset.acc));
    paintWhatsApp();
    if ($('#cajon').open) paintDrawer();
  }

  function paintAction(box, id) {
    const q = S.cart[id] || 0; box.replaceChildren();
    if (!q) box.append(h('button', { class: 'btn btn--sm', type: 'button', onclick: () => setQty(id, 1) }, 'Añadir al pedido'));
    else box.append(stepper(id, q));
  }
  function stepper(id, q) {
    return h('div', { class: 'stepper', role: 'group', 'aria-label': 'Cantidad' },
      h('button', { type: 'button', 'aria-label': 'Quitar uno', onclick: () => setQty(id, q - 1) }, '−'),
      h('output', { 'aria-live': 'polite' }, String(q)),
      h('button', { type: 'button', 'aria-label': 'Añadir uno', onclick: () => setQty(id, q + 1) }, '+'));
  }

  function paintCatalog() {
    const box = $('#catalogo'), chips = $('#chips'); box.replaceChildren(); chips.replaceChildren();
    if (!S.prods.length) { box.append(h('p', {}, 'Ahora mismo no hay productos disponibles.')); return; }
    for (const c of S.cats) {
      const items = S.prods.filter((p) => p.categoria === c.id); if (!items.length) continue;
      chips.append(h('a', { class: 'chip', href: '#cat-' + c.id }, c.nombre));
      box.append(h('div', { class: 'cat', id: 'cat-' + c.id },
        h('h3', {}, c.nombre),
        h('div', { class: 'rejilla' }, items.map((p) => h('article', { class: 'prod' },
          h('div', { class: 'prod__foto' },
            h('img', { src: p.imagen || '/img/foto-pendiente.webp', alt: p.imagen ? p.nombre : `${p.nombre} (foto pendiente)`, loading: 'lazy', width: '800', height: '600' }),
            S.site.provisional ? h('span', { class: 'prod__tag' }, 'Precio provisional') : null),
          h('div', { class: 'prod__cuerpo' },
            h('h4', { class: 'prod__nombre' }, p.nombre),
            h('p', { class: 'prod__desc' }, p.descripcion),
            h('div', { class: 'prod__fila' }, h('span', { class: 'precio' }, eur(p.precio)), h('div', { class: 'prod__accion', 'data-acc': p.id }))))))));
    }
  }

  const waLink = (text) => `https://wa.me/${S.site.whatsapp}${text ? '?text=' + encodeURIComponent(text) : ''}`;
  function cartText(extra) {
    const L = lines(); if (!L.length) return 'Hola, me gustaría hacer un pedido en Obrador El Indio.';
    return ['Hola, quiero hacer este pedido en Obrador El Indio:', '', ...L.map((l) => `• ${l.qty} × ${l.p.nombre} — ${eur(l.p.precio * l.qty)}`), '', `Total: ${eur(total())}`, ...(extra || [])].join('\n');
  }
  function paintWhatsApp() { if (!S.site) return; $('#wa-pedidos').href = waLink(cartText()); }

  // ---------- cajón de pedido ----------
  const dlg = $('#cajon');
  function openDrawer(step) { S.step = step || 1; S.error = ''; paintDrawer(); if (!dlg.open) dlg.showModal(); refresh(); }
  function closeDrawer() { if (dlg.open) dlg.close(); refresh(); }
  dlg.addEventListener('close', refresh);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) closeDrawer(); });

  function paintDrawer() {
    const body = $('#cajon-cuerpo'); body.replaceChildren();
    const L = lines();
    $('#cajon-t').textContent = S.step === 1 ? 'Mi pedido' : S.step === 2 ? 'Tus datos' : 'Resumen y pago';
    if (!L.length) {
      body.append(h('div', { class: 'vacio' }, h('p', { class: 'marker' }, 'Tu pedido está vacío'), h('a', { class: 'btn', href: '#productos', onclick: closeDrawer }, 'Ver productos')));
      return;
    }
    body.append(h('div', { class: 'mini-pasos', 'aria-hidden': 'true' }, [1, 2, 3].map((n) => h('span', { class: n <= S.step ? 'on' : '' }))));
    if (S.error) body.append(h('p', { class: 'error', role: 'alert' }, S.error));
    (S.step === 1 ? stepCart : S.step === 2 ? stepData : stepPay)(body, L);
  }

  function stepCart(body, L) {
    for (const l of L) body.append(h('div', { class: 'linea' },
      h('div', { class: 'linea__n' }, l.p.nombre), h('div', { class: 'linea__p' }, eur(l.p.precio * l.qty)),
      h('div', { class: 'linea__ctrl' }, stepper(l.p.id, l.qty), h('button', { class: 'quitar', type: 'button', onclick: () => setQty(l.p.id, 0) }, 'Quitar'))));
    body.append(h('div', { class: 'total' }, h('span', {}, 'Total'), h('strong', {}, eur(total()))));
    body.append(h('div', { class: 'acciones' },
      h('button', { class: 'btn btn--block', type: 'button', onclick: () => { S.step = 2; S.error = ''; paintDrawer(); $('#cajon-cuerpo').scrollTop = 0; } }, 'Continuar con el pedido'),
      h('a', { class: 'btn btn--negro btn--block', href: waLink(cartText()), target: '_blank', rel: 'noopener' }, 'Enviar por WhatsApp'),
      h('button', { class: 'volver', type: 'button', onclick: closeDrawer }, 'Seguir mirando productos')));
  }

  function minDate() { const d = new Date(); d.setDate(d.getDate() + (S.site.recogida.diasMinimosAntelacion || 1)); return ymd(d); }
  function maxDate() { const d = new Date(); d.setDate(d.getDate() + (S.site.recogida.diasMaximos || 30)); return ymd(d); }
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  function stepData(body) {
    const f = S.form, rc = S.site.recogida;
    const inp = (name, label, attrs) => h('label', { class: 'campo' }, h('span', {}, label), h('input', { name, value: f[name] || '', required: true, ...attrs }));
    const form = h('form', { novalidate: true, onsubmit: (e) => {
      e.preventDefault(); const fd = new FormData(form);
      for (const [k, v] of fd.entries()) f[k] = String(v).trim();
      f.acepta = form.elements.acepta.checked;
      const err = validate(f); if (err) { S.error = err; paintDrawer(); $('#cajon-cuerpo').scrollTop = 0; return; }
      S.error = ''; S.step = 3; paintDrawer(); $('#cajon-cuerpo').scrollTop = 0;
    } },
      inp('nombre', 'Nombre', { autocomplete: 'name', maxlength: '80' }),
      h('div', { class: 'dos' }, inp('telefono', 'Teléfono', { type: 'tel', autocomplete: 'tel', inputmode: 'tel', maxlength: '25' }), inp('email', 'Email', { type: 'email', autocomplete: 'email', inputmode: 'email', maxlength: '120' })),
      h('div', { class: 'dos' },
        inp('fecha', 'Día de recogida', { type: 'date', min: minDate(), max: maxDate() }),
        h('label', { class: 'campo' }, h('span', {}, 'Franja horaria'),
          h('select', { name: 'franja', required: true }, h('option', { value: '' }, 'Elige…'), rc.franjas.map((x) => h('option', { value: x, selected: f.franja === x }, x))))),
      h('label', { class: 'campo' }, h('span', {}, 'Notas (opcional)'), h('textarea', { name: 'notas', maxlength: '300', placeholder: 'Alergias, dedicatoria, etc.' }, f.notas || '')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'acepta', checked: f.acepta }), h('span', {}, 'He leído y acepto el ', h('a', { href: '/legal', target: '_blank' }, 'aviso legal, la política de privacidad y las condiciones de compra'), '.')),
      h('div', { class: 'acciones' },
        h('button', { class: 'btn btn--block', type: 'submit' }, 'Revisar mi pedido'),
        h('button', { class: 'volver', type: 'button', onclick: () => { S.step = 1; paintDrawer(); } }, '← Volver al carrito')));
    body.append(form);
  }
  function validate(f) {
    if ((f.nombre || '').length < 2) return 'Indica tu nombre.';
    if (!/^[+\d][\d\s().-]{7,}$/.test(f.telefono || '')) return 'Indica un teléfono válido.';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email || '')) return 'Indica un email válido.';
    if (!f.fecha || f.fecha < minDate() || f.fecha > maxDate()) return 'Elige un día de recogida válido (con al menos un día de antelación).';
    const wd = new Date(f.fecha + 'T12:00:00').getDay();
    if (S.site.recogida.diasCerrados.includes(wd)) return 'Ese día el obrador está cerrado. Elige otra fecha.';
    if (!f.franja) return 'Elige una franja horaria de recogida.';
    if (!f.acepta) return 'Debes aceptar el aviso legal y la política de privacidad.';
    return '';
  }
  const fechaLarga = (s) => new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(s + 'T12:00:00'));

  function stepPay(body, L) {
    const f = S.form;
    body.append(h('div', { class: 'resumen' }, h('h3', {}, 'Tu pedido'), h('ul', {}, L.map((l) => h('li', {}, h('span', {}, `${l.qty} × ${l.p.nombre}`), h('b', {}, eur(l.p.precio * l.qty))))),
      h('div', { class: 'total', style: 'margin-top:.6rem' }, h('span', {}, 'Total'), h('strong', {}, eur(total())))));
    body.append(h('div', { class: 'resumen' }, h('h3', {}, 'Recogida en el obrador'),
      h('p', {}, h('b', {}, fechaLarga(f.fecha)), ` · ${f.franja}`), h('p', {}, S.site.direccion),
      h('h3', { style: 'margin-top:.9rem' }, 'Tus datos'), h('p', {}, `${f.nombre} · ${f.telefono}`), h('p', {}, f.email), f.notas ? h('p', {}, 'Notas: ' + f.notas) : null,
      h('button', { class: 'quitar', type: 'button', onclick: () => { S.step = 2; paintDrawer(); } }, 'Modificar datos')));
    const acc = h('div', { class: 'acciones' });
    if (S.pay.enabled) {
      acc.append(
        h('button', { class: 'btn btn--block', type: 'button', disabled: S.busy, onclick: () => pay('tarjeta') }, S.busy ? 'Un momento…' : `Pagar ${eur(total())} con tarjeta`),
        h('button', { class: 'btn btn--negro btn--block', type: 'button', disabled: S.busy, onclick: () => pay('bizum') }, `Pagar ${eur(total())} con Bizum`),
        h('p', { class: 'seguro' }, 'Te llevaremos a la pasarela segura de pago de Redsys. Tu pedido se confirma cuando el pago queda verificado. No guardamos los datos de tu tarjeta.'));
    } else {
      acc.append(h('div', { class: 'aviso-pago' }, S.pay.reason === 'provisional'
        ? 'El pago online se activará cuando la web tenga el catálogo y los precios definitivos. Mientras tanto puedes enviar este mismo pedido por WhatsApp.'
        : 'El pago online todavía no está disponible. Puedes enviar este pedido por WhatsApp.'),
        h('a', { class: 'btn btn--negro btn--block', target: '_blank', rel: 'noopener', href: waLink(cartText([`Recogida: ${fechaLarga(f.fecha)}, ${f.franja}`, `Nombre: ${f.nombre}`, `Teléfono: ${f.telefono}`, f.notas ? `Notas: ${f.notas}` : ''].filter(Boolean))) }, 'Enviar pedido por WhatsApp'));
    }
    acc.append(h('button', { class: 'volver', type: 'button', onclick: () => { S.step = 2; paintDrawer(); } }, '← Volver'));
    body.append(acc);
  }

  async function pay(metodo) {
    if (S.busy) return; S.busy = true; S.error = ''; paintDrawer();
    try {
      const f = S.form;
      const order = await postJSON('/api/orders', {
        items: lines().map((l) => ({ id: l.p.id, qty: l.qty })),
        cliente: { nombre: f.nombre, telefono: f.telefono, email: f.email },
        recogida: { fecha: f.fecha, franja: f.franja }, notas: f.notas || '', aceptaCondiciones: true,
      });
      const p = await postJSON(`/api/orders/${order.id}/pay`, { token: order.token, metodo });
      const form = h('form', { method: 'POST', action: p.url, style: 'display:none' }, Object.entries(p.fields).map(([k, v]) => h('input', { type: 'hidden', name: k, value: v })));
      document.body.append(form); form.submit();
    } catch (e) { S.busy = false; S.error = e.message; paintDrawer(); $('#cajon-cuerpo').scrollTop = 0; }
  }

  // si se vuelve atrás desde la pasarela, el navegador restaura la página con los botones bloqueados
  window.addEventListener('pageshow', (e) => { if (e.persisted && S.busy) { S.busy = false; if (dlg.open) paintDrawer(); } });

  // ---------- inicialización ----------
  async function init() {
    $('#anio').textContent = new Date().getFullYear();
    const marquee = ['Medialunas', 'Alfajores', 'Empanadas', 'Pastafrola', 'Facturas', 'Lemon pie'];
    const track = $('#cinta'); const set = () => marquee.map((t) => h('span', {}, t, h('i')));
    track.append(...set(), ...set(), ...set(), ...set());

    // menú móvil
    const mb = $('#btn-menu'), mm = $('#menu-movil');
    const setMenu = (o) => { mm.classList.toggle('abierto', o); mb.setAttribute('aria-expanded', String(o)); };
    mb.addEventListener('click', () => setMenu(!mm.classList.contains('abierto')));
    mm.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });

    $('#btn-carrito').addEventListener('click', () => openDrawer(1));
    $('#barra-btn').addEventListener('click', () => openDrawer(1));
    $('#abrir-pedido').addEventListener('click', () => openDrawer(1));
    $('#cajon-x').addEventListener('click', closeDrawer);

    try {
      const [cfg, cat] = await Promise.all([getJSON('/api/config'), getJSON('/api/products')]);
      S.site = cfg.site; S.pay = cfg.payments; S.cats = cat.categorias; S.prods = cat.productos;
    } catch {
      $('#catalogo').replaceChildren(h('p', { class: 'error' }, 'No hemos podido cargar los productos. Recarga la página o pídenos por WhatsApp.'));
      return;
    }
    const s = S.site;
    if (s.provisional) $('#aviso-prov').hidden = false;
    if (s.imagenPortada) $('#img-portada').src = s.imagenPortada;
    // limpiar del carrito productos que ya no existen
    for (const id of Object.keys(S.cart)) if (!prodById(id)) delete S.cart[id];
    persist();

    $('#direccion').textContent = s.direccion;
    $('#horario').replaceChildren(...s.horario.flatMap((x, i) => (i ? [h('br'), x] : [x])));
    const q = encodeURIComponent(s.direccion.replace(/\(.*?\)/g, '').trim());
    $('#como-llegar').href = `https://www.google.com/maps/dir/?api=1&destination=${q}`;
    $('#mapa').src = `https://www.google.com/maps?q=${q}&output=embed`;
    $('#glovo-pedidos').href = s.glovoUrl; $('#t-gl').href = s.glovoUrl;
    $('#t-wa').href = waLink(''); $('#t-wa-t').textContent = s.whatsappMostrar;
    $('#t-ig').href = `https://instagram.com/${s.instagram}`; $('#t-ig-t').textContent = '@' + s.instagram;
    const ap = $('#aviso-pago');
    if (!S.pay.enabled) { ap.hidden = false; ap.textContent = S.pay.reason === 'provisional' ? 'Pago online: se activará con el catálogo definitivo. Ahora puedes preparar tu pedido y enviarlo por WhatsApp.' : 'Pago online: disponible muy pronto. Ahora puedes preparar tu pedido y enviarlo por WhatsApp.'; }

    paintCatalog(); refresh();
    // resalta la sección visible en el menú
    const links = [...document.querySelectorAll('.nav a')];
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) links.forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + en.target.id)); }), { rootMargin: '-45% 0px -50% 0px' });
      ['inicio', 'productos', 'pedidos', 'ubicacion', 'contacto'].forEach((id) => io.observe(document.getElementById(id)));
    }
    if (location.hash === '#pedido') openDrawer(1);
  }
  init();
})();
