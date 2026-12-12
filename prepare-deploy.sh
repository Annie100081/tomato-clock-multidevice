#!/bin/bash
set -euo pipefail

if [[ $# -ne 2 || ( "$1" != worker && "$1" != pages ) || ! "$2" =~ ^[a-z0-9][a-z0-9-]*$ ]]; then
  echo "用法：bash prepare-deploy.sh worker|pages Cloudflare实际项目名" >&2
  exit 2
fi
kind=$1
project=$2
cd "$(dirname "${BASH_SOURCE[0]}")"
root=$(pwd -P)
dist="$root/dist"

# 只打包网页运行所需的文件。新增网页资源时，更新这份清单。
files=(
  index.html index.css index.js site.webmanifest sw.js
  icons/favicon.png icons/appletouch.png icons/icon192.png icons/icon512.png
  icons/maskable192.png icons/maskable512.png
  sounds/focus-pluck.ogg sounds/focus-glass.ogg
  sounds/break-pizzicato.ogg sounds/break-8bit.ogg sounds/LICENSE-KENNEY.txt
)

version=$(git rev-parse --short HEAD)
branch=$(git rev-parse --abbrev-ref HEAD)
changes=$(git status --short -- . ':(exclude)dist')
stage=$(mktemp -d "$root/.deploy-stage.XXXXXX")
trap 'rm -rf -- "$stage"' EXIT
mkdir -p "$stage/icons" "$stage/sounds"
for file in "${files[@]}"; do
  if [[ ! -f "$file" || ! -s "$file" ]]; then
    echo "缺少文件或文件为空：$file" >&2
    exit 1
  fi
  cp "$file" "$stage/$file"
done
if ! grep -Fq '<title>番茄一刻</title>' "$stage/index.html"; then
  echo "首页标题不是「番茄一刻」，停止准备发布。" >&2
  exit 1
fi

# 校验通过后再替换产物。遇到非本脚本生成的 dist，保留它。
marker="$root/.prepared-dist"
if [[ -e "$dist" || -L "$dist" ]]; then
  if [[ ! -d "$dist" || -L "$dist" || ! -f "$marker" || -L "$marker" ]]; then
    echo "已有 dist，无法确认是本脚本生成的，请先检查并移走它。" >&2
    exit 1
  fi
  rm -rf -- "$dist"
fi
mv "$stage" "$dist"
touch "$marker"

printf '首页及资源检查通过（%s 个文件）\n' "${#files[@]}"
printf '发布目录：%s\nGit：%s @ %s\nCloudflare：%s / %s\n' "$dist" "$branch" "$version" "$kind" "$project"
if [[ -n "$changes" ]]; then
  printf '工作区有未提交改动，产物取自当前文件：\n%s\n' "$changes"
fi
echo "请先核对 Cloudflare 账号、项目和原网址。确认后手动运行："
if [[ "$kind" == worker ]]; then
  printf 'npx wrangler@latest deploy --name %s --assets %q\n' "$project" "$dist"
else
  printf 'npx wrangler@latest pages deploy %q --project-name %s\n' "$dist" "$project"
  echo "Pages 请先核对当前 Git 分支是否为该项目的生产分支；直接上传项目也可在控制台选 Production。"
fi
