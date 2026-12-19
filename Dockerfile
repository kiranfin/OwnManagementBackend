# The Scalable CLI needs glibc 2.38 or newer, so the images are based on Debian trixie.
FROM node:22-trixie-slim AS sc
ARG TARGETARCH
# Pinned: the JSON output of the CLI is not guaranteed to stay the same between releases.
ARG SC_VERSION=1.4.0
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /sc
# The tarball is only used when it matches the checksum list of the same release.
RUN set -eu; \
    case "${TARGETARCH:-amd64}" in \
      amd64) arch=x86_64 ;; \
      arm64) arch=aarch64 ;; \
      *) echo "Unsupported architecture: ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    base="https://github.com/ScalableCapital/scalable-cli/releases/download/v${SC_VERSION}"; \
    file="sc-v${SC_VERSION}-linux-${arch}-gnu.tar.gz"; \
    curl -fsSL -o "$file" "$base/$file"; \
    curl -fsSL -o SHA256SUMS "$base/sc-v${SC_VERSION}-SHA256SUMS"; \
    grep " $file\$" SHA256SUMS | sha256sum -c -; \
    tar -xzf "$file"; \
    install -m 0755 "$(find . -type f -name sc | head -n 1)" /usr/local/bin/sc; \
    /usr/local/bin/sc --version

FROM node:22-trixie-slim AS build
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

FROM node:22-trixie-slim
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=sc /usr/local/bin/sc /usr/local/bin/sc
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
# The agent the install script hands out to the servers (built next to the API, one version for both).
COPY --from=build /app/agent/dist ./agent/dist
COPY agent/install.sh ./agent/install.sh
COPY package.json ./
# Sessions of the Scalable CLI, one folder per connection. Mount a volume here so a login survives a new image.
ENV SC_DATA_DIR=/data/scalable
RUN mkdir -p /data/scalable && chmod 700 /data/scalable
EXPOSE 3000
# Apply pending migrations first, then start the API.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
