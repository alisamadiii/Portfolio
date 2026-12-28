#!/bin/sh
# Copies prod data into the local `portfolio` DB (wipes local first).
# PROD_DATABASE_URL = a URL that reaches prod (e.g. through an ssh tunnel).
set -e
: "${PROD_DATABASE_URL:?set PROD_DATABASE_URL}"
docker exec portfolio-pg sh -c 'dropdb -U postgres --if-exists --force portfolio && createdb -U postgres portfolio'
docker run --rm --network host postgres:17-alpine pg_dump -Fc --no-owner --no-acl -d "$PROD_DATABASE_URL" \
  | docker exec -i portfolio-pg pg_restore -U postgres -d portfolio --no-owner --no-acl
echo "local portfolio <- prod done"
