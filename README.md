# Obrador El Indio

- `web/` — la web (Node/Express) con pedidos y pago Redsys. **Lee `web/README.md`.**
- `logos/` — logos definitivos (SVG, PNG, JPG, PDF).
- `render.yaml` — despliegue en Render.

## Trabajar desde dos ordenadores

La primera vez en cada ordenador:

```
git clone https://github.com/bruno4848/obrador.git
cd obrador/web
npm install
copy .env.example .env
npm start
```

Cada vez que te sientas a trabajar (ANTES de tocar nada):

```
git pull
```

Cada vez que terminas (para que el otro lo pueda retomar):

```
git add -A
git commit -m "qué he cambiado"
git push
```

No se suben a GitHub (cada ordenador tiene los suyos): `web/.env` (contraseñas y claves de Redsys),
`web/storage/` (pedidos), `web/node_modules/` y `web/fotos-originales/`.
