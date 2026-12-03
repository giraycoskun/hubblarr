#!/usr/bin/env bash
set -euo pipefail

: "${KOMODO_URL:?Set the KOMODO_URL repository variable}"
: "${KOMODO_PROCEDURE:?Set the Komodo procedure name}"
: "${KOMODO_API_KEY:?Set the KOMODO_API_KEY repository secret}"
: "${KOMODO_API_SECRET:?Set the KOMODO_API_SECRET repository secret}"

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

request=$(jq -cn --arg procedure "$KOMODO_PROCEDURE" \
  '{type: "RunProcedure", params: {procedure: $procedure}}')
update=$(komodo execute "$request")
id=$(jq -er '._id | if type == "object" then .["$oid"] else . end | strings' <<<"$update")

echo "Started Komodo procedure ${KOMODO_PROCEDURE} (update ${id})."
query=$(jq -cn --arg id "$id" '{type: "GetUpdate", params: {id: $id}}')

for attempt in $(seq 1 360); do
  status=$(jq -r '.status // "Unknown"' <<<"$update")
  success=$(jq -r '.success // false' <<<"$update")

  if [[ "$status" == "Complete" ]]; then
    if [[ "$success" == "true" ]]; then
      echo "Komodo reported a successful ${KOMODO_PROCEDURE} run."
      exit 0
    fi
    echo "Komodo procedure ${KOMODO_PROCEDURE} failed. See update ${id} in Komodo." >&2
    exit 1
  fi

  if (( attempt % 12 == 0 )); then
    echo "Komodo procedure ${KOMODO_PROCEDURE} is still ${status} (${attempt}/360)."
  fi
  sleep 5
  update=$(komodo read "$query")
done

echo "Timed out waiting for Komodo procedure ${KOMODO_PROCEDURE} (update ${id})." >&2
exit 1
