# Образ приложения ТурДеск: внешних npm-зависимостей нет, поэтому сборка - простое копирование файлов
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DB_PATH=/app/data/tourdesk.db
COPY package.json ./
COPY server ./server
COPY public ./public
COPY docs/openapi.json ./docs/openapi.json
RUN mkdir -p /app/data && chown -R node:node /app
USER node
EXPOSE 3000
VOLUME ["/app/data"]
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:3000/api/health || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
