# Build environment for the WASM runtimes (docs/wasm-sdk.md): Linux, Node 22, CMake 3.27 or newer,
# Ninja, Python 3.10 or newer, Git. Emscripten 6.0.0 is installed into build/emsdk by the steps below,
# so the compiler lives in the build volume with the SDK state.
#
# Build the image, from the repository root:
#   docker build -t usd-webview-wasm tools/native-build/docker
# Add `--platform linux/amd64` (the validated host, slow on Apple Silicon) when arm64 fails.
#
# Build the wasm64 runtime. node_modules and build/ are volumes, so the Linux install does not replace
# the host's node_modules and the SDK build stays on a fast disk. Use a Docker memory limit above 8 GiB
# when the link step runs out of memory; BUILD_JOBS 4 suits 8 GiB.
#   docker run --rm -e BUILD_JOBS=4 -v "$PWD":/work -v usd-wasm-build:/work/build \
#     -v usd-wasm-node-modules:/work/node_modules -w /work usd-webview-wasm \
#     bash tools/native-build/docker/build-in-container.sh wasm64
FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential git python3 cmake ninja-build ca-certificates curl xz-utils \
    && rm -rf /var/lib/apt/lists/*
RUN arch="$(dpkg --print-architecture)" \
    && case "$arch" in amd64) node_arch=x64 ;; arm64) node_arch=arm64 ;; esac \
    && curl -fsSL "https://nodejs.org/dist/v22.12.0/node-v22.12.0-linux-${node_arch}.tar.xz" | tar -xJ -C /usr/local --strip-components=1 \
    && node --version && cmake --version | head -1
