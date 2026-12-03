#!/bin/sh
# Builds the version in mygo.config.ts, signs its update files and uploads them
# with the installers to a draft GitHub release (updates.github). Publishing the
# draft is what makes installed apps update to it.
#
# The update signing key comes from MYGO_UPDATER_PRIVATE_KEY (CI), else from the
# file MYGO_UPDATE_KEY_FILE, else from where `mygo keygen` wrote it.
set -eu
cd "$(dirname "$0")/.."

if [ -z "${RELEASE_ALLOW_DIRTY:-}" ] && [ -n "$(git status --porcelain)" ]; then
  echo "工作区有未提交的改动，发布的应用会和仓库里的源码对不上。请先提交，或设置 RELEASE_ALLOW_DIRTY=1 跳过此检查。" >&2
  exit 1
fi

if [ -z "${MYGO_UPDATER_PRIVATE_KEY:-}" ]; then
  key_file="${MYGO_UPDATE_KEY_FILE:-$HOME/Library/Application Support/mygo/update-keys/mygo-update.key}"
  if [ ! -f "$key_file" ]; then
    echo "找不到更新签名私钥：$key_file（可用 MYGO_UPDATE_KEY_FILE 指定路径，或用 MYGO_UPDATER_PRIVATE_KEY 直接传入内容）" >&2
    exit 1
  fi
  MYGO_UPDATER_PRIVATE_KEY="$(cat "$key_file")"
  export MYGO_UPDATER_PRIVATE_KEY
fi

GOSUMDB=sum.golang.google.cn exec go tool mygo build -upload "$@"
