FROM node:22-slim AS lint
WORKDIR /srv/lint
RUN npm install --no-audit --no-fund eslint@9.39.5 @eslint/js@9.39.5 globals@17.15.0

FROM python:3.13-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends default-jdk-headless gcc g++ libc6-dev golang-go \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 runner
COPY --from=lint /usr/local/bin/node /usr/local/bin/node

WORKDIR /srv
COPY --from=lint /srv/lint/node_modules /srv/lint/node_modules
COPY eslint.config.mjs /srv/lint/
COPY runner.py .

USER runner
ENV PYTHONDONTWRITEBYTECODE=1 TMPDIR=/tmp GOCACHE=/tmp/gocache
EXPOSE 8080
CMD ["python3", "-u", "runner.py"]
