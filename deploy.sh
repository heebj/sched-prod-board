#!/bin/sh
# Builds dist/ from HEAD and pushes it, plus any recordings in ../rec, to the gh-pages branch.
set -e
SHA=$(./build.sh)
[ -d ../rec ] && mkdir -p dist/rec && cp ../rec/*.webm dist/rec/ 2>/dev/null || true
touch dist/.nojekyll
cd dist
rm -rf .git && git init -q -b gh-pages && git add -A
git -c user.name=heebj -c user.email=heebj@users.noreply.github.com commit -qm "Deploy $SHA"
git push -qf https://github.com/heebj/sched-prod-board.git gh-pages
rm -rf .git
echo "deployed $SHA"
