FROM node:latest@sha256:f8e5d4bb28fa55c74f1345166a082a10b7c68f22304350c1ce0d18358ae94996 AS base
WORKDIR /app
ARG SOURCE
COPY ${SOURCE}/package*.json ./
RUN npm ci --no-audit --no-fund
FROM base AS frontend
COPY ${SOURCE}/ ./
FROM base AS backend
COPY services/api/src ./src
COPY services/database/migrations ./migrations
COPY demo/*.mjs ./demo/
CMD ["node","demo/launch.mjs"]
