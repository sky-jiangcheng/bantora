#!/usr/bin/env bash
# 本地补打 macOS 通用包（universal dmg）并上传到已发布的 GitHub Release。
#
#   ./scripts/release-macos.sh                 # 按 tauri.conf.json 的版本打 vX.Y.Z
#   ./scripts/release-macos.sh v1.4.0          # 指定 tag（必须与版本号一致）
#   ./scripts/release-macos.sh --no-upload     # 只打包，不上传
#   ./scripts/release-macos.sh --check         # 只检查依赖与 tag 状态
#
# 什么时候用它：CI 的 macOS job 长时间分不到 runner（job 详情里 runner_name 为空、
# 0 个 step），等下去没有意义。本机 1~2 分钟就能出包，产物与 CI 一致
# （--target universal-apple-darwin + .github/tauri-build.ci.json）。

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FRONTEND="$ROOT/frontend"
TAURI="$ROOT/src-tauri"
CONFIG="$ROOT/.github/tauri-build.ci.json"
TARGET="universal-apple-darwin"
BUNDLE="$TAURI/target/$TARGET/release/bundle"
TAG=""
UPLOAD=1
CHECK_ONLY=0

info() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!\033[0m %s\n' "$*" >&2; }
ok()   { printf '\033[1;32m✓\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31m✗\033[0m %s\n' "$*" >&2; exit 1; }

for arg in "$@"; do
  case "$arg" in
    --no-upload) UPLOAD=0 ;;
    --check) CHECK_ONLY=1 ;;
    -h|--help) sed -n '2,16p' "${BASH_SOURCE[0]}"; exit 0 ;;
    v*) TAG="$arg" ;;
    *) fail "未知参数: $arg" ;;
  esac
done

[ "$(uname -s)" = "Darwin" ] || fail "这个脚本只能在 macOS 上跑（universal 包需要两个 Apple target）"

PRODUCT="$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["productName"])' "$TAURI/tauri.conf.json")"
VERSION="$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["version"])' "$TAURI/tauri.conf.json")"
[ -n "$TAG" ] || TAG="v$VERSION"
[ "$TAG" = "v$VERSION" ] || fail "tag $TAG 与 src-tauri/tauri.conf.json 的版本 $VERSION 不一致"

info "检查构建依赖"
for bin in rustc cargo node npm; do
  command -v "$bin" >/dev/null 2>&1 || fail "缺少 $bin"
done
ok "rust / node 就绪"

if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
  ok "gh 已登录（$(gh api user --jq .login)）"
  if gh release view "$TAG" >/dev/null 2>&1; then
    ok "Release $TAG 已存在，将上传到它"
  else
    warn "Release $TAG 还不存在（先推 tag 让 CI 建 release，或 gh release create ${TAG}）"
    [ "$UPLOAD" -eq 1 ] && [ "$CHECK_ONLY" -eq 0 ] && fail "没有 release 可上传"
  fi
else
  warn "gh 未登录，上传需要先 gh auth login"
  UPLOAD=0
fi

[ "$CHECK_ONLY" -eq 1 ] && { ok "检查完成（$PRODUCT $VERSION / ${TAG}）"; exit 0; }

# x86_64 target 是本机不一定装过的那一半，装了才有 universal。
if ! rustup target list --installed | grep -qx "x86_64-apple-darwin"; then
  info "安装 x86_64-apple-darwin target"
  rustup target add x86_64-apple-darwin
fi
if ! cargo tauri --version >/dev/null 2>&1; then
  fail "缺少 tauri-cli：cargo install tauri-cli --version '^2' --locked"
fi

info "构建前端"
if [ ! -d "$FRONTEND/node_modules" ]; then
  (cd "$FRONTEND" && npm ci)
fi
(cd "$FRONTEND" && npm run build)

# 与 CI 同样的参数：universal target + 跳过 beforeBuildCommand 的 CI 配置。
# tauri 的 bundle_dmg.sh 在新版 macOS 上偶发失败（Finder AppleScript 权限违例）：
# build 非零退出不直接结束，只要 app 已产出就交给下面的 hdiutil 兜底。
if ! (cd "$TAURI" && cargo tauri build --target "$TARGET" --config "$CONFIG"); then
  warn "cargo tauri build 非零退出；若 app 已产出则走 hdiutil 兜底"
fi

APP_DIR="$BUNDLE/macos/$PRODUCT.app"
DMG_DIR="$BUNDLE/dmg"
DMG="$DMG_DIR/${PRODUCT}_${VERSION}_universal.dmg"

# dmg 没产出时用系统命令兜底（与 build-desktop.sh 同策）。
if [ ! -f "$DMG" ]; then
  [ -d "$APP_DIR" ] || fail "打包失败：没有 $APP_DIR"
  warn "tauri 的 dmg 脚本没产出镜像，改用 hdiutil"
  for vol in /Volumes/dmg.*; do
    [ -d "$vol" ] && hdiutil detach "$vol" >/dev/null 2>&1 || true
  done
  rm -f "$DMG_DIR"/rw.*.dmg
  mkdir -p "$DMG_DIR"
  STAGE="$DMG_DIR/stage"
  rm -rf "$STAGE"; mkdir -p "$STAGE"
  cp -R "$APP_DIR" "$STAGE/"
  ln -s /Applications "$STAGE/Applications"
  cat > "$STAGE/首次打开请右键.txt" <<'README'
SentenceCraft 没有做 Apple 公证，首次打开会被 Gatekeeper 拦截，这是正常的。

安装：把这个窗口里的 SentenceCraft.app 拖到右边的 Applications 文件夹。
打开：在「应用程序」里按住 Control 点 SentenceCraft → 打开 → 再点一次「打开」。
      或者执行：xattr -cr /Applications/SentenceCraft.app
README
  hdiutil create -volname "$PRODUCT" -srcfolder "$STAGE" -ov -format UDZO "$DMG" >/dev/null
  rm -rf "$STAGE" "$DMG_DIR"/rw.*.dmg
fi

[ -f "$DMG" ] || fail "没有产出 dmg"

ARCHS="$(lipo -info "$APP_DIR/Contents/MacOS/opensay" 2>/dev/null || true)"
case "$ARCHS" in
  *x86_64*arm64*|*arm64*x86_64*) ok "双架构：$ARCHS" ;;
  *) fail "不是 universal 包：$ARCHS" ;;
esac
ok "dmg：${DMG}（$(du -h "$DMG" | cut -f1 | tr -d ' ')）"

if [ "$UPLOAD" -eq 1 ]; then
  info "上传到 Release $TAG"
  gh release upload "$TAG" "$DMG" --clobber
  ok "已上传：https://github.com/$(gh repo view --json nameWithOwner --jq .nameWithOwner)/releases/download/$TAG/$(basename "$DMG")"
else
  warn "跳过上传（--no-upload）；手动上传：gh release upload $TAG \"$DMG\" --clobber"
fi