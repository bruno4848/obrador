/* Obrador El Indio · carta (lee /api/carta, que sale de data/carta.json) */
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const eur = (n) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(n);

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) { if (k == null || k === false) continue; e.append(k.nodeType ? k : document.createTextNode(k)); }
    return e;
  }

  $('#anio').textContent = new Date().getFullYear();

  fetch('/api/carta', { headers: { Accept: 'application/json' } })
    .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
    .then(({ categorias, productos }) => {
      const box = $('#carta'), chips = $('#chips'); box.replaceChildren(); chips.replaceChildren();
      for (const c of categorias) {
        const items = productos.filter((p) => p.categoria === c.id); if (!items.length) continue;
        chips.append(h('a', { class: 'chip', href: '#cat-' + c.id }, c.nombre));
        box.append(h('section', { class: 'carta-cat', id: 'cat-' + c.id },
          h('h2', {}, c.nombre),
          c.nota ? h('p', { class: 'carta-nota' }, c.nota) : null,
          h('ul', { class: 'carta-lista' }, items.map((p) => h('li', { class: 'carta-item' },
            h('div', { class: 'carta-item__txt' },
              h('div', { class: 'carta-item__top' }, h('h3', {}, p.nombre), p.precio != null ? h('span', { class: 'carta-precio' }, eur(p.precio)) : null),
              h('p', {}, p.descripcion)),
            h('div', { class: 'carta-item__pie' },
              // Preparado, sin conectar: más adelante irá a WhatsApp, Glovo y pago (Bizum / Redsys)
              h('button', { class: 'btn btn--sm', type: 'button', 'data-pedir': p.id }, 'Pedir')))))));
      }
      if (!box.children.length) box.append(h('p', {}, 'La carta no está disponible ahora mismo.'));

      // Categoría activa en la navegación mientras se desplaza
      const links = [...chips.children];
      if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver((es) => es.forEach((e) => {
          if (e.isIntersecting) links.forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + e.target.id));
        }), { rootMargin: '-25% 0px -65% 0px' });
        box.querySelectorAll('.carta-cat').forEach((s) => io.observe(s));
      }
    })
    .catch(() => { $('#carta').replaceChildren(h('p', {}, 'No se ha podido cargar la carta. Inténtalo de nuevo en un momento.')); });
})();
