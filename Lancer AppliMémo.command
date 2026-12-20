#!/bin/bash
# Double-clic : ouvre AppliMémo sur http://localhost:8000 (adresse acceptée par Google, contrairement à file://).
# Laisse la fenêtre du Terminal ouverte tant que tu utilises l'appli ; ferme-la pour arrêter.
cd "$(dirname "$0")" || exit 1
PORT=8000
URL="http://localhost:$PORT"

fin() { echo; read -r -n 1 -p "Appuie sur une touche pour fermer."; exit 1; }

if curl -s --max-time 2 "$URL/app.js" | grep -q "APP_VERSION = '1.2.10'"; then
  echo "AppliMémo tourne déjà : ouverture de $URL"
  open "$URL"
  exit 0
fi
if lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Le port $PORT est déjà utilisé par autre chose (peut-être une autre version de l'appli)."
  echo "Ferme l'autre fenêtre du Terminal, puis relance."
  fin
fi
PY=/usr/local/bin/python3.12
[ -x "$PY" ] || PY=$(command -v python3)
[ -n "$PY" ] || { echo "Python 3 est introuvable."; fin; }

echo "AppliMémo : $URL"
echo "Laisse cette fenêtre ouverte. Pour arrêter : ferme-la."
( sleep 1; open "$URL" ) &
# --bind 127.0.0.1 : l'appli n'est visible que depuis ce Mac, pas depuis le réseau
exec "$PY" -m http.server $PORT --bind 127.0.0.1
