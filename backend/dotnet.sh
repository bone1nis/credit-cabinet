#!/usr/bin/env bash
# Запуск dotnet в контейнере SDK, если на машине нет локального .NET.
# Пример (из папки backend):  ./dotnet.sh test
# Монтируется весь репозиторий: тесты сверяют контракт с docs/ml-examples.
set -euo pipefail
cd "$(dirname "$0")"
if command -v dotnet >/dev/null 2>&1; then exec dotnet "$@"; fi
ROOT="$(cd .. && pwd)"
exec docker run --rm -v "$ROOT":/repo -v credit-cabinet-nuget:/root/.nuget/packages \
  -e DOTNET_CLI_TELEMETRY_OPTOUT=1 -e DOTNET_NOLOGO=1 -w /repo/backend \
  mcr.microsoft.com/dotnet/sdk:10.0 dotnet "$@"
