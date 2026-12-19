#!/usr/bin/env bash
set -euo pipefail

ROOT="/workspace/chats/34df2d0adf9fe97019f9d8f2"
cd "$ROOT"

if [ -z "${GH_TOKEN:-}" ]; then
  echo 'GH_TOKEN is not set. Do not set it here.' >&2
  exit 1
fi

echo 'This test script only uploads and does not publish a real release now.'

