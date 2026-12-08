(() => {
  const eur = (c) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(c / 100);
  const m = document.getElementById('m'), f = document.getElementById('f'), n = document.getElementById('n');
  const e = (t, c, x) => { const el = document.createElement(t); if (c) el.className = c; if (x != null) el.textContent = x; return el; };
  async function load() {
    const r = await fetch('/api/admin/orders', { cache: 'no-store' });
    if (!r.ok) { m.textContent = 'No se pudieron cargar los pedidos.'; return; }
    const { orders } = await r.json();
    const list = orders.filter((o) => !f.value || o.estado === f.value);
    m.replaceChildren();
    n.textContent = `${list.length} pedidos · ${new Date().toLocaleTimeString('es-ES')}`;
    if (!list.length) m.append(e('p', 'muted', 'No hay pedidos con este filtro.'));
    for (const o of list) {
      const c = e('article', 'o'), h = e('h2');
      h.append(e('span', '', o.id), e('span', 'tag ' + o.estado, o.estado === 'pagado' ? 'PAGADO' : 'PENDIENTE DE PAGO'), e('span', '', eur(o.totalCents)));
      if (o.provisional) h.append(e('span', 'warn', 'DATOS PROVISIONALES'));
      const g = e('div', 'grid'), a = e('div'), b = e('div'), d = e('div');
      a.append(e('strong', '', 'Cliente'), e('div', '', o.cliente.nombre), e('div', '', o.cliente.telefono), e('div', '', o.cliente.email));
      b.append(e('strong', '', 'Recogida'), e('div', '', `${o.recogida.fecha} · ${o.recogida.franja}`), e('div', 'muted', 'Pedido: ' + new Date(o.creado).toLocaleString('es-ES')));
      if (o.pagadoEn && o.pago) b.append(e('div', 'muted', `Pagado ${new Date(o.pagadoEn).toLocaleString('es-ES')} (${o.pago.metodo}) · aut. ${o.pago.autorizacion || '—'}`));
      d.append(e('strong', '', 'Productos')); const ul = e('ul');
      for (const i of o.items) ul.append(e('li', '', `${i.qty} × ${i.nombre} — ${eur(i.precioCents * i.qty)}`));
      d.append(ul); if (o.notas) d.append(e('div', 'muted', 'Notas: ' + o.notas));
      g.append(a, b, d); c.append(h, g); m.append(c);
    }
  }
  document.getElementById('r').onclick = load; f.onchange = load; load(); setInterval(load, 30000);
})();
