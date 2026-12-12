#!/usr/bin/env bash
# Re-installs the native plugin after editing native/cordova-plugin-bxc-media.
# An absolute path is used: cordova-lib misreads relative local paths on Windows.
set -e
cd "$(dirname "$0")/.."
DIR="$(cd native/cordova-plugin-bxc-media && (pwd -W 2>/dev/null || pwd))"
cordova plugin rm cordova-plugin-bxc-media || true
cordova plugin add "$DIR"
