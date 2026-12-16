#!/usr/bin/env bash
# Chama cada endpoint de leitura e falha se algum responder com erro.
# Uso: bash backend/scripts/smoke.sh http://localhost:5100
set -euo pipefail

BASE="${1:-http://localhost:5100}"

paths=(
  "/health"
  "/api/v1/species"
  "/api/v1/species?threatenedOnly=true&q=tartaruga"
  "/api/v1/species/1"
  "/api/v1/occurrences?limit=10"
  "/api/v1/occurrences?bbox=-48,-28,-38,-12&fromYear=2000&group=whale"
  "/api/v1/insights/summary"
  "/api/v1/insights/hotspots?cellSize=0.5&top=10"
  "/api/v1/insights/trends?speciesId=1"
  "/api/v1/ingestion/runs"
  "/api/v1/oceanography/stations"
  "/api/v1/oceanography/stations/abrolhos/telemetry?metric=dissolvedOxygen"
  "/api/v1/expeditions"
  "/api/v1/expeditions/1"
  "/api/v1/alerts"
)

for path in "${paths[@]}"; do
  status=$(curl -s -o /tmp/smoke-body -w "%{http_code}" "$BASE$path")
  if [[ "$status" != 200 ]]; then
    echo "FALHOU $status $path"
    cat /tmp/smoke-body
    exit 1
  fi
  echo "ok     $status $path"
done
