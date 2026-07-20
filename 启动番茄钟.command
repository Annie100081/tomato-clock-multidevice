#!/bin/zsh

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "${PROJECT_DIR}" || exit 1

PORT=4173
URL="http://127.0.0.1:${PORT}"
APP_MARKER="<title>番茄一刻</title>"

if curl --silent --max-time 1 "${URL}" | grep -q "${APP_MARKER}"; then
  open "${URL}"
  exit 0
fi

if curl --silent --max-time 1 "${URL}" >/dev/null 2>&1; then
  echo "无法启动：${PORT} 端口已经被另一个本地服务器占用。"
  echo "现在打开的不是番茄一刻，而可能是从其他目录启动的 python3 -m http.server。"
  echo
  echo "解决办法：关闭占用 ${PORT} 的终端窗口，或在终端运行："
  echo "lsof -nP -iTCP:${PORT} -sTCP:LISTEN"
  echo "找到 PID 后运行：kill PID"
  echo
  osascript -e 'display alert "无法启动番茄一刻" message "4173 端口已经被另一个本地服务器占用。请先关闭那个服务器，再双击启动番茄钟。"'
  exit 1
fi

if command -v python3 >/dev/null 2>&1; then
  PYTHON="$(command -v python3)"
elif [[ -x "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3" ]]; then
  PYTHON="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3"
else
  osascript -e 'display alert "无法启动番茄一刻" message "需要先安装 Python 3，或直接双击 index.html 使用基础功能。"'
  exit 1
fi

echo "番茄一刻已启动：${URL}"
echo "浏览器打开后，可以最小化这个窗口。"
echo "需要停止时，回到这里按 Control + C。"
echo

"${PYTHON}" -m http.server "${PORT}" --bind 127.0.0.1 --directory "${PROJECT_DIR}" &
SERVER_PID=$!

trap 'kill "${SERVER_PID}" 2>/dev/null' EXIT INT TERM
sleep 1
open "${URL}"
wait "${SERVER_PID}"
