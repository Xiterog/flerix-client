#!/usr/bin/env bash
set -euo pipefail

ROOT="/workspace/chats/34df2d0adf9fe97019f9d8f2"
cd "$ROOT"

if [ -z "${GH_TOKEN:-}" ]; then
  echo 'GH_TOKEN is not set. Do not set it here.' >&2
  echo 'Save it in Freebuff under Settings -> Project settings -> Secrets as GH_TOKEN.' >&2
  exit 1
fi

PAYLOAD_FILE="$ROOT/artifacts/release-payload-126.json"
TAG="v1.2.6"
OWNER="Xiterog"
REPO="flerix-client"
ASSETS=(
  "$ROOT/release/FLERIX-CLIENT-1.2.6-x64.exe"
  "$ROOT/release/latest.yml"
)

if [ ! -f "$PAYLOAD_FILE" ]; then
  echo "Release payload missing: $PAYLOAD_FILE" >&2
  exit 1
fi

BODY=$(jq -r '.body' "$PAYLOAD_FILE")
TAG_NAME=$(jq -r '.tag_name' "$PAYLOAD_FILE")
RELEASE_NAME=$(jq -r '.name' "$PAYLOAD_FILE")
DRAFT=$(jq -r '.draft' "$PAYLOAD_FILE")
PREREL=$(jq -r '.prerelease' "$PAYLOAD_FILE")

echo "Tag: $TAG_NAME"
echo "Draft: $DRAFT"
echo "Prerelease: $PREREL"

RELEASE_URL=$(curl -s -X POST \
  -H "Authorization: Bearer $GH_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  -H "X-GitHub-Api-Version: 2022-11-28" \
  -H "Content-Type: application/json" \
  -d "$(jq -n \
    --arg tag "$TAG_NAME" \
    --arg name "$RELEASE_NAME" \
    --arg body "$BODY" \
    --argjson draft "$DRAFT" \
    --argjson prerelease "$PREREL" \
    '{tag_name: $tag, name: $name, body: $body, draft: $draft, prerelease: $prerelease}')" \
  "https://api.github.com/repos/$OWNER/$REPO/releases")

RELEASE_ID=$(echo "$RELEASE_URL" | jq -r '.id // empty')

if [ -z "$RELEASE_ID" ] || [ "$RELEASE_ID" = "null" ]; then
  echo "Failed to create release. Response:" >&2
  echo "$RELEASE_URL" >&2
  exit 1
fi

echo "Release created: $RELEASE_ID (draft=$DRAFT)"

for ASSET in "${ASSETS[@]}"; do
  if [ ! -f "$ASSET" ]; then
    echo "Asset missing: $ASSET" >&2
    continue
  fi

  FILENAME=$(basename "$ASSET")
  UPLOAD_URL="https://uploads.github.com/repos/$OWNER/$REPO/releases/$RELEASE_ID/assets?name=$FILENAME"

  echo "Uploading $FILENAME to $UPLOAD_URL"

  HTTP_CODE=$(curl -s -X POST "$UPLOAD_URL" \
    -H "Authorization: Bearer $GH_TOKEN" \
    -H "Content-Type: application/octet-stream" \
    --header "Content-Disposition: attachment; filename=\"$FILENAME\"" \
    --data-binary "@$ASSET" \
    -o /tmp/publish-upload-body.json \
    -w '%{http_code}' \
    -D /tmp/publish-upload-headers.txt)

  if [ "$HTTP_CODE" != "201" ]; then
    echo "Upload failed for $FILENAME (HTTP $HTTP_CODE)." >&2
    echo "Body:" >&2
    cat /tmp/publish-upload-body.json >&2 || true
    echo "" >&2
    echo "Headers:" >&2
    cat /tmp/publish-upload-headers.txt >&2 || true
    echo "" >&2
    continue
  fi

  echo "Asset uploaded: $FILENAME (HTTP $HTTP_CODE)"
done

echo "Done."
