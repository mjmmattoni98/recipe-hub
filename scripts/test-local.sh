#!/usr/bin/env bash
# Runs every test against a throwaway PostgreSQL container, so the database
# tests need no setup and can never reach the hosted database.
# Usage: pnpm test:local
set -euo pipefail

container="recipe-hub-test-$$"
trap 'docker rm --force --volumes "$container" >/dev/null 2>&1 || true' EXIT

docker run --detach --name "$container" --publish 127.0.0.1::5432 \
  --tmpfs /var/lib/postgresql/data \
  --env POSTGRES_HOST_AUTH_METHOD=trust --env POSTGRES_DB=recipe_hub_test \
  postgres:17 -c fsync=off >/dev/null

# Set here rather than inherited, so a DATABASE_URL in the shell or in .env is
# never used
export DATABASE_URL="postgresql://postgres@$(docker port "$container" 5432/tcp)/recipe_hub_test"
export BETTER_AUTH_SECRET="test-secret-not-used-anywhere-else"
export BETTER_AUTH_URL="http://localhost:3000"
export CRON_SECRET="test-secret-not-used-anywhere-else"

# Over TCP, because the image's setup phase only listens on the socket
if ! timeout 30 bash -c "until docker exec $container pg_isready --host 127.0.0.1; do sleep 0.1; done" >/dev/null 2>&1; then
  docker logs "$container"
  exit 1
fi

pnpm db:migrate
pnpm test
