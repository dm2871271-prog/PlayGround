#!/usr/bin/env bash
set -euo pipefail

SCRIPT_PATH="${BASH_SOURCE[0]}"
[[ "$SCRIPT_PATH" == /* ]] || SCRIPT_PATH="$PWD/$SCRIPT_PATH"
PROJECT_DIR="${SCRIPT_PATH%/*}"
cd "$PROJECT_DIR"
PROJECT_DIR="$(pwd -P)"

run() {
  /usr/bin/time -p "$@"
}

run npm ci
run rm -rf "$PROJECT_DIR/dist"
run mkdir -p "$PROJECT_DIR/dist"
run cp index.html game.js styles.css icon.svg manifest.webmanifest "$PROJECT_DIR/dist/"

DEPLOYMENT_OUTPUT=/home/runner/work/_temp/omgithub-web/deployment-output.json
run mkdir -p "${DEPLOYMENT_OUTPUT%/*}"
run env PROJECT_DIR="$PROJECT_DIR" DEPLOYMENT_OUTPUT="$DEPLOYMENT_OUTPUT" node --input-type=module -e '
  import { writeFile } from "node:fs/promises";
  const project = process.env.PROJECT_DIR;
  const directory = `${project}/dist`;
  await writeFile(process.env.DEPLOYMENT_OUTPUT, JSON.stringify({ project, directory }));
'

PORT="${PORT:-3000}"
export PORT
exec /usr/bin/time -p env STATIC_DIR="$PROJECT_DIR/dist" node "$PROJECT_DIR/server.mjs"
