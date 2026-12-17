#!/usr/bin/env bash
#
# Verifies that every digest-pinned Docker Hub image pulled through mirror.gcr.io (Google's
# cache of Docker Hub) also exists in the same repository on Docker Hub. Dependabot reads new
# tags and digests from the mirror, so this check fails a PR that would bring in a digest the
# image's publisher never released.
#
# Only digest existence is checked, not that the tag still points to it: official images rebuild
# their tags, so a valid pin can drift from its tag over time.
#
# HEAD requests for manifests do not count toward Docker Hub's pull rate limit.
#
# TODO(SMR-847): remove this script and its workflow once FROM lines use canonical docker.io
# names with mirror.gcr.io configured as a Docker daemon mirror.

set -euo pipefail

readonly MIRROR_REGISTRY='mirror.gcr.io'
readonly DOCKER_HUB_AUTH_URL='https://auth.docker.io/token?service=registry.docker.io'
readonly DOCKER_HUB_REGISTRY_URL='https://registry-1.docker.io/v2'
readonly MANIFEST_MEDIA_TYPES=(
  'application/vnd.oci.image.index.v1+json'
  'application/vnd.docker.distribution.manifest.list.v2+json'
  'application/vnd.oci.image.manifest.v1+json'
  'application/vnd.docker.distribution.manifest.v2+json'
)
readonly PINNED_MIRROR_FROM_PATTERN="^FROM[[:space:]]+${MIRROR_REGISTRY//./\\.}/[^[:space:]]+@sha256:[0-9a-f]{64}"

accept_header="Accept: $(IFS=','; echo "${MANIFEST_MEDIA_TYPES[*]}")"
failures=0
checked=0

while IFS=: read -r dockerfile _line_number from_line; do
  image_reference="$(awk '{print $2}' <<<"$from_line")"
  image_path="${image_reference#"${MIRROR_REGISTRY}/"}"
  image_name="${image_path%%[:@]*}"
  digest="${image_reference##*@}"

  if [[ "$image_name" != */* ]]; then
    docker_hub_repository="library/${image_name}"
  else
    docker_hub_repository="$image_name"
  fi

  token="$(curl --silent --fail --show-error \
    "${DOCKER_HUB_AUTH_URL}&scope=repository:${docker_hub_repository}:pull" | jq -r '.token')"
  status="$(curl --silent --head --output /dev/null --write-out '%{http_code}' \
    --header "Authorization: Bearer ${token}" \
    --header "$accept_header" \
    "${DOCKER_HUB_REGISTRY_URL}/${docker_hub_repository}/manifests/${digest}")"

  checked=$((checked + 1))
  if [[ "$status" == '200' ]]; then
    echo "ok    ${dockerfile}: ${image_reference}"
  else
    echo "FAIL  ${dockerfile}: ${image_reference} (Docker Hub returned HTTP ${status} for ${docker_hub_repository}@${digest})"
    failures=$((failures + 1))
  fi
done < <(git ls-files -z -- '*Dockerfile' | xargs -0 grep -nHE "$PINNED_MIRROR_FROM_PATTERN" || true)

echo "Checked ${checked} pinned ${MIRROR_REGISTRY} image reference(s); ${failures} not found on Docker Hub."
if ((failures > 0)); then
  exit 1
fi
