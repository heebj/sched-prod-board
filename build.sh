#!/bin/sh
# Copies app/ to dist/ and stamps the build sha (R6) into the head and the footer.
set -e
SHA=$(git rev-parse --short=12 HEAD)
rm -rf dist && cp -R app dist
sed -i '' "s/__BUILD_SHA__/$SHA/g" dist/index.html
echo "$SHA"
