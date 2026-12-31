#!/bin/sh
# Usage : scripts/check-image.sh IMAGE ÉDITION COMMIT
# Démarre l'image avec les restrictions du déploiement, puis vérifie sa version et sa page.
set -eu
page=/
env=
box=$(docker run --detach --read-only --cap-drop ALL --security-opt no-new-privileges --user 1000:1000 \
  --memory 256m --env PUBLIC_URL=https://jeu.test $env --publish 127.0.0.1::3001 "$1")
trap 'docker logs "$box"; docker rm --force "$box" > /dev/null' EXIT
url=http://$(docker port "$box" 3001)
health=$(curl --silent --show-error --retry 20 --retry-delay 1 --retry-all-errors "$url/health")
echo "$health"
echo "$health" | grep -q -- "-$(echo "$3" | cut -c1-12)\""
curl --silent --show-error --fail --output /dev/null "$url$page"
