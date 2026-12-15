#!/usr/bin/env sh
# Keeps the grading rules identical in the app and the edge functions.
set -e
cd "$(dirname "$0")/.."
{ echo "// COPY of js/analyze.js so the server grades products exactly like the app. Run scripts/sync_shared.sh after editing js/analyze.js."; cat js/analyze.js; } > supabase/functions/_shared/analyze.js
echo "synced supabase/functions/_shared/analyze.js"
