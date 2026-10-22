#!/usr/bin/env bash
# Apply a prepared source release on the Linux VPS. No Git and no volume reset.
set -euo pipefail
release_dir="$(cd "${1:?Pass the unpacked release directory}" && pwd)"
deploy_root="${DEPLOY_ROOT:-/opt/alpha-hack}"
case "$release_dir" in
  "$deploy_root"/releases/*) ;;
  *) echo 'Release must be inside DEPLOY_ROOT/releases' >&2; exit 1 ;;
esac
test -f "$deploy_root/.env.vps"
compose=(docker compose --env-file "$deploy_root/.env.vps" -f "$release_dir/deploy/compose.vps.yml")
"${compose[@]}" config --quiet
# Registry on the VPS can be briefly unreachable (e.g. IPv6 route): retry the build instead of failing the release.
build_with_retry() {
  local attempt status=0 delay="${BUILD_RETRY_DELAY:-15}"
  for attempt in 1 2 3; do
    "${compose[@]}" build "$1" && return 0
    status=$?
    echo "Build of $1 failed with code $status (attempt $attempt/3); retrying in ${delay}s" >&2
    sleep "$delay"
  done
  return "$status"
}
build_with_retry backend
build_with_retry ml-cashflow
build_with_retry ml-chat
build_with_retry frontend
"${compose[@]}" up -d --wait --wait-timeout 180
"${compose[@]}" restart frontend
# Restart returns before nginx is ready; wait for its HTTP healthcheck again.
"${compose[@]}" up -d --wait --wait-timeout 180
curl --fail --silent --show-error --retry 10 --retry-delay 2 --retry-all-errors --connect-timeout 5 --max-time 10 --retry-max-time 60 "${DEPLOY_HEALTH_URL:-http://127.0.0.1/health}"
ln -sfnT "$release_dir" "$deploy_root/current"
printf '\nRelease applied: %s\n' "$release_dir"
