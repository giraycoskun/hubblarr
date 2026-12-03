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

read_resource() {
  local type="$1"
  local name="$2"
  local request
  case "$type" in
    Stack)
      request=$(jq -cn --arg name "$name" '{type: "GetStack", params: {stack: $name}}')
      ;;
    Deployment)
      request=$(jq -cn --arg name "$name" '{type: "GetDeployment", params: {deployment: $name}}')
      ;;
    Build)
      request=$(jq -cn --arg name "$name" '{type: "GetBuild", params: {build: $name}}')
      ;;
    *)
      echo "Unsupported resource type for tags: ${type}" >&2
      return 1
      ;;
  esac
  komodo read "$request"
}

resource_id() {
  jq -er '._id | if type == "object" then .["$oid"] else . end | strings'
}

preflight_deployment() {
  local name="$1"
  local build_name="$2"
  local deployment build build_id image_type linked_build redeploy state deployments

  deployment=$(read_resource Deployment "$name")
  build=$(read_resource Build "$build_name")
  build_id=$(resource_id <<<"$build")
  image_type=$(jq -r '.config.image.type // ""' <<<"$deployment")
  linked_build=$(jq -r '.config.image.params.build_id // ""' <<<"$deployment")
  redeploy=$(jq -r '.config.redeploy_on_build // false' <<<"$deployment")

  deployments=$(komodo read "$(jq -cn --arg name "$name" \
    '{type: "ListDeployments", params: {query: {names: [$name]}}}')")
  state=$(jq -r '.[0].info.state // "Unknown"' <<<"$deployments")

  echo "Deployment ${name}: image=${image_type}, linked_build=${linked_build}, redeploy_on_build=${redeploy}, state=${state}."

  if [[ "$image_type" != "Build" ]]; then
    echo "Deployment ${name} is not configured to run Build ${build_name}." >&2
    return 1
  fi
  if [[ "$linked_build" != "$build_id" ]]; then
    echo "Deployment ${name} is linked to a different Build (${linked_build}); expected ${build_id} for ${build_name}." >&2
    return 1
  fi
  if [[ "$redeploy" != "true" ]]; then
    echo "Deployment ${name} does not have Redeploy on Build enabled." >&2
    return 1
  fi
  case "$state" in
    NotDeployed|Exited|Unknown|not_deployed|exited|unknown)
      echo "Deployment ${name} is ${state}; Komodo only auto-redeploys a running Deployment." >&2
      return 1
      ;;
  esac
}

wait_for_deployment() {
  local name="$1"
  local since="$2"
  local resource id request updates candidate status success update_id
  resource=$(read_resource Deployment "$name")
  id=$(resource_id <<<"$resource")
  request=$(jq -cn --arg id "$id" \
    '{type: "ListUpdates", params: {query: {"target.type": "Deployment", "target.id": $id, operation: "Deploy"}}}')

  for attempt in $(seq 1 120); do
    updates=$(komodo read "$request")
    candidate=$(jq -c --argjson since "$since" \
      '[.updates[]? | select((.start_ts // 0) >= $since)] | sort_by(.start_ts) | last // empty' <<<"$updates")

    if [[ -n "$candidate" ]]; then
      status=$(jq -r '.status // "Unknown"' <<<"$candidate")
      success=$(jq -r '.success // false' <<<"$candidate")
      update_id=$(jq -r '.id // empty' <<<"$candidate")

      if [[ "$status" == "Complete" ]]; then
        if [[ "$success" == "true" ]]; then
          echo "Komodo Deployment ${name} completed (update ${update_id})."
          return 0
        fi
        echo "Komodo Deployment ${name} failed (update ${update_id})." >&2
        return 1
      fi
    fi

    if (( attempt % 12 == 0 )); then
      echo "Waiting for Komodo Deployment ${name} deploy (${attempt}/120)."
    fi
    sleep 5
  done

  echo "Timed out waiting for Komodo Deployment ${name} deploy." >&2
  return 1
}

update_resource_tag() {
  local type="$1"
  local name="$2"
  local tag="$3"
  local kind="$4"
  local resource id tags_json preserved preserved_count new_tags body

  case "$kind" in
    dev|prod) ;;
    *)
      echo "Unsupported KOMODO_TAG_KIND: ${kind}" >&2
      return 1
      ;;
  esac

  resource=$(read_resource "$type" "$name")
  id=$(resource_id <<<"$resource")
  tags_json=$(komodo read '{"type": "ListTags", "params": {}}')

  preserved=$(jq -cn \
    --argjson resource "$resource" \
    --argjson tags "$tags_json" \
    --arg kind "$kind" '
      ($tags
        | map({
            key: (._id | if type == "object" then .["$oid"] else . end),
            value: .name
          })
        | from_entries) as $names
      | [($resource.tags // [])[] as $tag_id
          | ($names[$tag_id] // "") as $tag_name
          | select(
              if $kind == "dev" then
                ($tag_name | test("^dev-[0-9]") | not)
              else
                ($tag_name | test("^v[0-9]+\\.[0-9]+\\.[0-9]+$") | not)
              end
            )
          | $tag_id
        ]
    ')
  preserved_count=$(jq 'length' <<<"$preserved")
  new_tags=$(jq -cn --argjson preserved "$preserved" --arg tag "$tag" \
    '$preserved + [$tag] | unique')
  body=$(jq -cn --arg type "$type" --arg id "$id" --argjson tags "$new_tags" \
    '{type: "UpdateResourceMeta", params: {target: {type: $type, id: $id}, tags: $tags}}')

  komodo write "$body" >/dev/null
  echo "Set Komodo tag ${tag} on ${type} ${name} (preserved ${preserved_count} unrelated tags)."
}

request=$(jq -cn --arg type "$KOMODO_OPERATION" --argjson params "$params" \
  '{type: $type, params: $params}')

if [[ -n "${KOMODO_WAIT_DEPLOY_TARGET:-}" ]]; then
  preflight_deployment "$KOMODO_WAIT_DEPLOY_TARGET" "$KOMODO_RESOURCE"
fi

operation_started_ms=$(date +%s%3N)
update=$(komodo execute "$request")
id=$(jq -er '._id | if type == "object" then .["$oid"] else . end | strings' <<<"$update")
operation_start_ts=$(jq -r '.start_ts // 0' <<<"$update")
if [[ "$operation_start_ts" == "0" ]]; then
  operation_start_ts=$operation_started_ms
fi

echo "Started Komodo ${KOMODO_OPERATION} for ${KOMODO_RESOURCE} (update ${id})."
query=$(jq -cn --arg id "$id" '{type: "GetUpdate", params: {id: $id}}')

for attempt in $(seq 1 360); do
  status=$(jq -r '.status // "Unknown"' <<<"$update")
  success=$(jq -r '.success // false' <<<"$update")

  if [[ "$status" == "Complete" ]]; then
    if [[ "$success" != "true" ]]; then
      echo "Komodo ${KOMODO_OPERATION} failed for ${KOMODO_RESOURCE}. See update ${id} in Komodo." >&2
      exit 1
    fi
    break
  fi

  if (( attempt % 12 == 0 )); then
    echo "Komodo ${KOMODO_OPERATION} is still ${status} (${attempt}/360)."
  fi

  if (( attempt == 360 )); then
    echo "Timed out waiting for Komodo ${KOMODO_OPERATION} (update ${id})." >&2
    exit 1
  fi

  sleep 5
  update=$(komodo read "$query")
done

echo "Komodo reported a successful ${KOMODO_OPERATION} for ${KOMODO_RESOURCE}."

if [[ -n "${KOMODO_WAIT_DEPLOY_TARGET:-}" ]]; then
  wait_for_deployment "$KOMODO_WAIT_DEPLOY_TARGET" "$operation_start_ts"
fi

if [[ -n "${KOMODO_TAG:-}" ]]; then
  : "${KOMODO_TAG_TARGET_TYPE:?Set KOMODO_TAG_TARGET_TYPE to Stack or Deployment}"
  : "${KOMODO_TAG_TARGET:?Set KOMODO_TAG_TARGET to the resource name}"
  : "${KOMODO_TAG_KIND:?Set KOMODO_TAG_KIND to prod or dev}"
  update_resource_tag "$KOMODO_TAG_TARGET_TYPE" "$KOMODO_TAG_TARGET" "$KOMODO_TAG" "$KOMODO_TAG_KIND"
fi
