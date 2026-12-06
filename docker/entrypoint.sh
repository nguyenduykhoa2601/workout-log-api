#!/bin/sh
set -e

bun run scripts/migrate.ts
exec bun run src/main.ts
