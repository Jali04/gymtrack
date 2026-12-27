#!/bin/bash
# xcodebuild mit genau einem zweiten Anlauf, und nur bei einem bekannten Fall: Expo sucht beim Bauen seine
# Module und bricht das fest nach 5 Sekunden ab. Auf langsamen Macs von GitHub reicht das nicht immer.
# Expo rät dann selbst: „Build again to retry the scan“. Jeder andere Fehler zählt sofort.
set -uo pipefail
log=$(mktemp)
trap 'rm -f "$log"' EXIT

xcodebuild "$@" 2>&1 | tee "$log"
code=${PIPESTATUS[0]}
if [ "$code" -ne 0 ] && grep -q "Scanning for @ExpoModule classes didn't complete" "$log"; then
  echo '::warning::Expo hat seine Module nicht rechtzeitig gefunden, zweiter Anlauf.'
  xcodebuild "$@"
  code=$?
fi
exit "$code"
