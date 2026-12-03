#!/usr/bin/env bash
set -euo pipefail

: "${KOMODO_URL:?Set the KOMODO_URL repository variable}"
: "${KOMODO_OPERATION:?Set KOMODO_OPERATION to RunBuild or DeployStack}"
: "${KOMODO_RESOURCE:?Set KOMODO_RESOURCE to the Komodo resource name}"
: "${KOMODO_API_KEY:?Set the KOMODO_API_KEY repository secret}"
: "${KOMODO_API_SECRET:?Set the KOMODO_API_SECRET repository secret}"

case "$KOMODO_OPERATION" in
  RunBuild)
    params=$(jq -cn --arg build "$KOMODO_RESOURCE" '{build: $build}')
    ;;
  DeployStack)
    params=$(jq -cn --arg stack "$KOMODO_RESOURCE" '{stack: $stack}')
    ;;
  *)
    echo "Unsupported KOMODO_OPERATION: ${KOMODO_OPERATION}" >&2
    exit 1
    ;;
esac

komodo() {
  local path="$1"
  local body="$2"
  local response_file http_code
  response_file=$(mktemp)

  if ! http_code=$(curl --silent --show-error \
    --connect-timeout 10 --max-time 30 \
    -H 'Content-Type: application/json' \
    -H "X-Api-Key: ${KOMODO_API_KEY}" \
    -H "X-Api-Secret: ${KOMODO_API_SECRET}" \
    --output "$response_file" --write-out '%{http_code}' \
    --data "$body" "${KOMODO_URL%/}/${path}"); then
    echo "Komodo API ${path} request failed before receiving a response." >&2
    cat "$response_file" >&2
    rm -f "$response_file"
    return 1
  fi

  if [[ "$http_code" != 2* ]]; then
    echo "Komodo API ${path} returned HTTP ${http_code}:" >&2
    cat "$response_file" >&2
    echo >&2
    rm -f "$response_file"
    return 1
  fi

  cat "$response_file"
  rm -f "$response_file"
}

request=$(jq -cn --arg type "$KOMODO_OPERATION" --argjson params "$params" \
  '{type: $type, params: $params}')
update=$(komodo execute "$request")
id=$(jq -er '._id | if type == "object" then .["$oid"] else . end | strings' <<<"$update")

echo "Started Komodo ${KOMODO_OPERATION} for ${KOMODO_RESOURCE} (update ${id})."
query=$(jq -cn --arg id "$id" '{type: "GetUpdate", params: {id: $id}}')

for attempt in $(seq 1 360); do
  status=$(jq -r '.status // "Unknown"' <<<"$update")
  success=$(jq -r '.success // false' <<<"$update")

  if [[ "$status" == "Complete" ]]; then
    if [[ "$success" == "true" ]]; then
      echo "Komodo reported a successful ${KOMODO_OPERATION} for ${KOMODO_RESOURCE}."
      exit 0
    fi
    echo "Komodo ${KOMODO_OPERATION} failed for ${KOMODO_RESOURCE}. See update ${id} in Komodo." >&2
    exit 1
  fi

  if (( attempt % 12 == 0 )); then
    echo "Komodo ${KOMODO_OPERATION} is still ${status} (${attempt}/360)."
  fi
  sleep 5
  update=$(komodo read "$query")
done

echo "Timed out waiting for Komodo ${KOMODO_OPERATION} (update ${id})." >&2
exit 1
