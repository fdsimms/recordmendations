# The API only. The web app is built by .github/workflows/pages.yml and served by GitHub Pages;
# the iPhone app is built on a Mac (README.md).
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production NODE_NO_WARNINGS=1
COPY server/package.json server/package-lock.json server/
RUN npm ci --prefix server --omit=dev --no-audit --no-fund
COPY shared shared
COPY server/src server/src
# Scripts run with fly ssh: acting on a report, saving a backup and the one-off Airtable import (README.md).
COPY server/scripts server/scripts
# Node runs the TypeScript directly (type stripping, Node 22.18 and later).
CMD ["node", "server/src/index.ts"]
