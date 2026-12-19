#!/usr/bin/env bash
# Assemble le site publié sur GitHub Pages : la branche main à la racine, la branche dev (si elle existe) dans dev/.
# Usage : publier.sh <dossier de main> <dossier de dev, ou -> <dossier de sortie>
# Chaque dossier est une copie de travail git : le numéro du commit sert de numéro de cache hors ligne (const VERSION de sw.js).
set -euo pipefail
MAIN="$1"; DEV="$2"; OUT="$3"

prepare() {   # $1 = source, $2 = destination, $3 = « dev » pour la version Développement
  local src="$1" dst="$2" kind="${3:-}" sha
  sha=$(git -C "$src" rev-parse --short=7 HEAD)
  mkdir -p "$dst"
  cp -a "$src/." "$dst/"
  rm -rf "$dst/.git" "$dst/.github"
  # numéro de cache : change à chaque publication, sans qu'il faille y penser (sinon l'ancienne version resterait en cache sur les appareils)
  if grep -q "^const VERSION = '[^']*';" "$dst/sw.js"; then
    sed -i "s/^const VERSION = '[^']*';/const VERSION = 'b$sha';/" "$dst/sw.js"
    grep -q "^const VERSION = 'b$sha';" "$dst/sw.js" || echo "::warning::numéro de cache non remplacé ($dst)"
  else
    echo "::warning::sw.js sans « const VERSION » ($dst) : numéro de cache inchangé"
  fi
  if [ "$kind" = dev ]; then   # un nom distinct si la version Développement est ajoutée à l'écran d'accueil
    sed -i 's/"name": "AppliMémo"/"name": "AppliMémo DEV"/; s/"short_name": "AppliMémo"/"short_name": "AppliMémo DEV"/' "$dst/manifest.webmanifest"
    sed -i 's/<title>AppliMémo<\/title>/<title>AppliMémo DEV<\/title>/; s/name="apple-mobile-web-app-title" content="AppliMémo"/name="apple-mobile-web-app-title" content="AppliMémo DEV"/' "$dst/index.html"
  fi
  echo "publié : $dst ($sha)"
}

rm -rf "$OUT"; mkdir -p "$OUT"
prepare "$MAIN" "$OUT"
if [ "$DEV" != "-" ] && [ -d "$DEV" ]; then prepare "$DEV" "$OUT/dev" dev; fi
touch "$OUT/.nojekyll"
test -f "$OUT/index.html"
