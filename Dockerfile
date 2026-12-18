FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
COPY agent ./agent
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
# The agent the install script hands out to the servers (built next to the API, one version for both).
COPY --from=build /app/agent/dist ./agent/dist
COPY agent/install.sh ./agent/install.sh
COPY package.json ./
EXPOSE 3000
# Apply pending migrations first, then start the API.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
