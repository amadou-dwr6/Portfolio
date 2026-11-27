#!/usr/bin/env bash
# Met à jour le code du portfolio sans toucher à vos données.
set -euo pipefail
cd "$(dirname "$0")"
git pull
sudo docker compose -f docker-compose.prod.yml up -d --build
echo "✅ Portfolio mis à jour."
