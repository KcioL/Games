#!/bin/bash
# Au début d'une session dans le cloud : récupère le tableau de bord (dépôt stats-sites)
# à côté du dépôt Games, pour pouvoir y ajouter le suivi des nouveaux jeux.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

racine="${CLAUDE_PROJECT_DIR:-$(pwd)}"
tdb="$(cd "$racine/.." && pwd)/kciol/stats-sites"

if git -C "$tdb" rev-parse HEAD >/dev/null 2>&1; then
  # déjà là : simple mise à jour (sans bloquer la session si le réseau ne répond pas)
  git -C "$tdb" pull --ff-only --quiet || echo "stats-sites : mise à jour impossible, copie existante gardée" >&2
elif [ ! -e "$tdb" ]; then
  mkdir -p "$(dirname "$tdb")"
  (cd / && GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1 --quiet https://github.com/KcioL/stats-sites "$tdb") \
    || echo "stats-sites : clonage impossible" >&2
else
  echo "stats-sites : $tdb existe déjà mais n'est pas un dépôt git, rien n'a été touché" >&2
fi
