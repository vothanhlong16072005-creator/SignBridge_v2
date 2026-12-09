FROM node:22.23.2-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates ffmpeg && rm -rf /var/lib/apt/lists/*
RUN npm install --global pnpm@10.17.1
WORKDIR /srv/signbridge
COPY . .
RUN pnpm install --filter @signbridge/api... --frozen-lockfile && pnpm --filter @signbridge/api... build
USER node
WORKDIR /srv/signbridge/apps/api
CMD ["node", "dist/src/main.js"]
