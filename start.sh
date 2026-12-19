#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
for tool in uv pnpm; do
  command -v "$tool" >/dev/null || { echo "缺少 $tool，请先阅读 README.md"; exit 1; }
done
test -f .env || { echo "请复制 .env.example 为 .env 并配置数据库和模型"; exit 1; }
export NEXT_TELEMETRY_DISABLED=1
(cd frontend && pnpm install)
(cd backend && uv sync --python 3.12 && uv run alembic upgrade head)
(cd backend && exec .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000) &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
for i in {1..60}; do
  kill -0 "$server" 2>/dev/null || exit 1
  if curl --noproxy localhost,127.0.0.1 -fs http://127.0.0.1:8000/api/state >/dev/null; then
    (cd frontend && pnpm dev)
    exit
  fi
  sleep 1
done
echo "后端启动超时"
exit 1
