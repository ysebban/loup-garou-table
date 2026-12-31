# Une image par édition : docker build --build-arg EDITION=table --build-arg RELEASE_COMMIT=$(git rev-parse HEAD) .
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
ARG EDITION RELEASE_COMMIT
RUN node scripts/release.ts "$EDITION" /app \
 && cd /app \
 && npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app .
USER 1000:1000
EXPOSE 3001
CMD ["node", "server/index.js"]
