# Obrador El Indio · imagen de producción
FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

# Solo dependencias de producción (express + compression)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server.js ./
COPY lib ./lib
COPY data ./data
COPY private ./private
COPY public ./public

# Los pedidos se guardan en /data: monta ahí un disco persistente (si no, se pierden en cada despliegue)
ENV STORAGE_DIR=/data
RUN mkdir -p /data && chown -R node:node /data
VOLUME /data

USER node
ENV PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:${PORT}/healthz || exit 1

CMD ["node", "server.js"]
