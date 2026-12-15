#!/usr/bin/env bash
# バージョンを上げる: tools/bump-version.sh 1.3.0 "おしらせの文"
#  - index.html の APP_VERSION / APP_NEWS と、js の ?v= （キャッシュ対策）を書きかえる
#  - そのあと CHANGELOG.md を書いて、コミットとタグづけをする
set -euo pipefail
cd "$(dirname "$0")/.."
v="${1:?使い方: tools/bump-version.sh X.Y.Z \"おしらせの文\"}"
news="${2:?おしらせの文を指定してください}"
[[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "X.Y.Z の形で指定してください" >&2; exit 1; }
VER="$v" NEWS="$news" python3 - <<'PY'
import os, re
p = 'index.html'; s = open(p, encoding='utf-8').read()
v, news = os.environ['VER'], os.environ['NEWS'].replace("'", "\\'")
s = re.sub(r"window\.APP_VERSION = '[^']*';", f"window.APP_VERSION = '{v}';", s)
s = re.sub(r"window\.APP_NEWS = '[^']*';", lambda m: f"window.APP_NEWS = '{news}';", s)
s = re.sub(r'(src="js/[\w-]+\.js)\?v=[^"]*"', rf'\1?v={v}"', s)
open(p, 'w', encoding='utf-8').write(s)
PY
echo "index.html を $v にしました。"
echo "つぎに: CHANGELOG.md を書く → git commit → git tag v$v → git push origin main --tags"
