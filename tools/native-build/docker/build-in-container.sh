#!/usr/bin/env bash
# Runs inside the container of the Dockerfile beside it. See the comment there.
set -euo pipefail
arch="${1:?Usage: build-in-container.sh wasm32|wasm64}"
git config --global --add safe.directory /work
npm ci
if [[ ! -d build/emsdk ]]; then
  mkdir -p build
  git clone --branch 6.0.0 --depth 1 https://github.com/emscripten-core/emsdk.git build/emsdk
  test "$(git -C build/emsdk rev-parse HEAD)" = d223ae73c6998296e3ab27cf81dc2c2c9fd383de
  ./build/emsdk/emsdk install 6.0.0
  ./build/emsdk/emsdk activate 6.0.0
fi
export EMSDK_ROOT="$PWD/build/emsdk"
npm run native:source -- "$arch"
