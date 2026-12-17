#!/usr/bin/env bash
# Character Builder launcher.
#   ./run.sh              start the app (downloads the 5etools data on first run)
#   ./run.sh --update     pull the newest 5etools data, then start
#   ./run.sh --port 6000  use another port (default 5050)
#   ./run.sh --no-browser don't open a browser window
#   ./run.sh --dev        also link the test pages (cb-engine-test.html, cb-sweep-test.html)
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DATA="$HERE/5etools-src"
REPO="https://github.com/5etools-mirror-3/5etools-src.git"
PORT=5050
UPDATE=0
OPEN=1
DEV=0

while [ $# -gt 0 ]; do
	case "$1" in
		--update) UPDATE=1 ;;
		--port) PORT="$2"; shift ;;
		--no-browser) OPEN=0 ;;
		--dev) DEV=1 ;;
		-h|--help) sed -n '2,7p' "$0"; exit 0 ;;
		*) echo "Unknown option: $1"; exit 1 ;;
	esac
	shift
done

for cmd in git python3; do
	command -v "$cmd" >/dev/null 2>&1 || { echo "Please install $cmd first (e.g. sudo apt install $cmd)."; exit 1; }
done

if [ ! -d "$DATA/.git" ]; then
	echo "First run: downloading the 5etools data (about 200 MB, images and audio skipped)..."
	git clone --depth 1 --filter=blob:none --no-checkout "$REPO" "$DATA"
	git -C "$DATA" sparse-checkout set --no-cone '/*' '!/audio/' '!/img/'
	git -C "$DATA" checkout
elif [ "$UPDATE" = 1 ]; then
	echo "Updating the 5etools data..."
	git -C "$DATA" fetch --depth 1 origin
	git -C "$DATA" reset --hard FETCH_HEAD
fi

# Put the app next to the 5etools pages so its data paths and links resolve.
ln -sfn "$HERE/charbuilder.html" "$DATA/charbuilder.html"
ln -sfn "$HERE/charbuilder" "$DATA/charbuilder"
if [ "$DEV" = 1 ]; then
	ln -sfn "$HERE/tests" "$DATA/cbtests"
	ln -sfn "$HERE/tests/engine-test.html" "$DATA/cb-engine-test.html"
	ln -sfn "$HERE/tests/sweep-test.html" "$DATA/cb-sweep-test.html"
	echo "Tests: http://127.0.0.1:$PORT/cb-engine-test.html  and  http://127.0.0.1:$PORT/cb-sweep-test.html"
fi
# The site expects these index files (filled by the live site's deploy); empty ones are fine offline.
for d in homebrew prerelease; do
	mkdir -p "$DATA/$d"
	[ -f "$DATA/$d/index.json" ] || echo '{}' > "$DATA/$d/index.json"
done

VERSION="$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['version'])" "$DATA/package.json" 2>/dev/null || echo '?')"
URL="http://127.0.0.1:$PORT/charbuilder.html"
echo "5etools data version $VERSION"
echo "Character Builder: $URL"
echo "Full 5etools site:  http://127.0.0.1:$PORT/index.html"
echo "Press Ctrl+C to stop."

python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$DATA" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null; exit 0' INT TERM EXIT
sleep 1
if ! kill -0 "$SERVER" 2>/dev/null; then echo "Could not start the server on port $PORT (already in use? try --port 5051)"; exit 1; fi

if [ "$OPEN" = 1 ]; then
	if command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1 || true
	elif command -v open >/dev/null 2>&1; then open "$URL" || true
	fi
fi
wait "$SERVER"
