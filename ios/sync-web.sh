#!/bin/sh
# Copy the web app into ios/WebAssets/: what the app shows when its very first start has no
# internet (afterwards the site's own service worker does that). No sw.js, no models/.
set -e
cd "$(dirname "$0")"
rm -rf WebAssets
mkdir -p WebAssets
cp ../index.html ../gear.html ../manifest.webmanifest ../version.json WebAssets/
cp -R ../css ../js ../icons ../fonts ../samples ../data WebAssets/
echo "WebAssets ready: $(find WebAssets -type f | wc -l | tr -d ' ') files"
