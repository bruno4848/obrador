(() => {
  const q = new URLSearchParams(location.search), id = q.get('o'), t = q.get('t'), r = q.get('r');
  const box = document.getElementById('estado');
  const eur = (c) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(c / 100);
  const h = (tag, a, ...k) => { const e = document.createElement(tag); if (a) for (const [x, v] of Object.entries(a)) e.setAttribute(x, v); k.flat().forEach((n) => e.append(n && n.nodeType ? n : document.createTextNode(n))); return e; };
  const show = (...n) => box.replaceChildren(...n);
  const home = h('a', { class: 'btn', href: '/' }, 'Volver a la web');
  if (!id || !t) { show(h('h1', 0, 'Pedido no encontrado'), h('p', 0, 'El enlace no es válido.'), home); return; }
  const fecha = (s) => new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(s + 'T12:00:00'));
  let tries = 0;
  async function check() {
    let d;
    try { const x = await fetch(`/api/orders/${encodeURIComponent(id)}/status?t=${encodeURIComponent(t)}`, { cache: 'no-store' }); if (!x.ok) throw 0; d = await x.json(); }
    catch { show(h('h1', 0, 'Pedido no encontrado'), h('p', 0, 'No hemos podido localizar este pedido.'), home); return; }
    if (d.estado === 'pagado') {
      try { localStorage.removeItem('oei_cart_v1'); } catch {}
      show(h('h1', { class: 'ok' }, '¡Pedido confirmado!'),
        h('p', 0, `Gracias, ${d.nombre}. Hemos verificado tu pago de `, h('b', 0, eur(d.totalCents)), '.'),
        h('p', 0, 'Número de pedido: ', h('b', 0, d.id)),
        h('p', 0, 'Recógelo el ', h('b', 0, fecha(d.recogida.fecha)), ` · ${d.recogida.franja}`),
        h('h2', 0, 'Resumen'), h('ul', 0, d.items.map((i) => h('li', 0, `${i.qty} × ${i.nombre} — ${eur(i.precioCents * i.qty)}`))), h('div', { style: 'margin-top:1.4rem' }, home));
      return;
    }
    if (r === 'ko' || tries > 12) {
      show(h('h1', { class: 'ko' }, r === 'ko' ? 'El pago no se ha completado' : 'Aún no hemos recibido la confirmación del pago'),
        h('p', 0, r === 'ko' ? 'No se ha realizado ningún cargo, o el banco lo ha rechazado. Tu pedido NO está confirmado.' : 'Si el banco te ha cobrado, la confirmación puede tardar unos minutos: recarga esta página en un rato. Tu pedido todavía NO está confirmado.'),
        h('p', 0, 'Número de pedido: ', h('b', 0, d.id)), h('div', { style: 'display:grid;gap:1rem;margin-top:1.2rem' }, h('a', { class: 'btn', href: '/#pedido' }, 'Volver a intentarlo'), home));
      return;
    }
    show(h('h1', 0, h('span', { class: 'cargando' }), 'Verificando tu pago…'), h('p', 0, 'No cierres esta página: tu pedido se confirmará en cuanto el banco valide el pago.'));
    tries++; setTimeout(check, 2500);
  }
  check();
})();
