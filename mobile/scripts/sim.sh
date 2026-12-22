#!/usr/bin/env bash
# ArtLink iOS 시뮬레이터 도우미 (2026-11-12) — 안드로이드 emu.sh 의 짝. 맥 + Xcode 가 있어야 한다.
#   bash mobile/scripts/sim.sh <명령>
#   start       시뮬레이터 띄우기(이미 떠 있으면 그대로) — 기기는 SIM_DEVICE(기본: 떠 있는 것, 없으면 'iPhone 17')
#   dev         앱이 맥의 개발 서버(http://localhost:5173)를 보게: cap sync + 빌드·설치·실행 (시뮬레이터는 맥의 localhost 를 그대로 본다)
#   prod        앱이 실서버(https://artlink.cc)를 보게 다시 sync + 빌드·설치·실행  ⚠️ 비회원 통계에 방문이 남는다
#   run         앱 실행(이미 설치돼 있을 때)
#   shot [이름]  스크린샷 → $OUT/<이름>.png
#   url <주소>   주소 열기 — https://artlink.cc/… 는 유니버설 링크(서버 검증이 된 뒤에만 앱으로), kakao…:// 같은 스킴도
#   push <json>  가짜 푸시(APNs 페이로드 파일)를 앱에 보낸다 — 알림을 눌렀을 때의 이동 확인용(FCM 을 거치지 않는다)
#   log         앱 로그 따라가기(Ctrl+C 로 끝)
#   uninstall   앱 지우기
# WebView 안을 들여다보려면: 디버그 빌드를 띄운 채 맥 사파리 → 개발자용 → 시뮬레이터 → localhost
set -euo pipefail
BUNDLE="cc.artlink.app"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${SIM_OUT:-$HERE/.sim-out}"; mkdir -p "$OUT"
DD="${SIM_DERIVED:-$OUT/DerivedData}"
cmd="${1:-}"; shift || true

booted_udid() { xcrun simctl list devices booted | sed -n 's/.*(\([0-9A-F-]\{36\}\)) (Booted).*/\1/p' | head -1; }
ensure_booted() {
  local udid; udid="$(booted_udid)"
  if [ -z "$udid" ]; then
    xcrun simctl boot "${SIM_DEVICE:-iPhone 17}"
    xcrun simctl bootstatus booted -b >/dev/null
    udid="$(booted_udid)"
  fi
  open -a Simulator >/dev/null 2>&1 || true
  echo "$udid"
}
build_install_run() {
  local udid; udid="$(ensure_booted)"
  # 기기 한 대만 겨냥해 그 아키텍처로만 빌드한다(처음엔 카카오·Firebase 패키지를 받느라 몇 분 걸린다)
  (cd "$HERE/ios/App" && xcodebuild -project App.xcodeproj -scheme App -configuration Debug \
      -destination "id=$udid" -derivedDataPath "$DD" build 2>&1 \
      | { grep -E "error:|warning: GoogleService|BUILD (SUCCEEDED|FAILED)" || true; } | sort -u | tail -20)
  local app="$DD/Build/Products/Debug-iphonesimulator/App.app"
  [ -d "$app" ] || { echo "빌드 결과가 없다: $app" >&2; exit 1; }
  xcrun simctl terminate "$udid" "$BUNDLE" >/dev/null 2>&1 || true
  xcrun simctl install "$udid" "$app"
  xcrun simctl launch "$udid" "$BUNDLE" >/dev/null && echo "app started"
}

case "$cmd" in
  start) ensure_booted ;;
  dev)
    (cd "$HERE" && ARTLINK_APP_URL=http://localhost:5173 npm run -s sync:ios 2>&1 | tail -3)
    build_install_run ;;
  prod)
    (cd "$HERE" && npm run -s sync:ios 2>&1 | tail -2)
    build_install_run ;;
  run) xcrun simctl launch "$(ensure_booted)" "$BUNDLE" ;;
  shot) f="$OUT/${1:-shot-$(date +%H%M%S)}.png"; xcrun simctl io "$(ensure_booted)" screenshot "$f" >/dev/null 2>&1; echo "$f" ;;
  url) xcrun simctl openurl "$(ensure_booted)" "$1" ;;
  push) xcrun simctl push "$(ensure_booted)" "$BUNDLE" "$1" ;;
  log) xcrun simctl spawn "$(ensure_booted)" log stream --level debug --predicate 'process == "App"' ;;
  uninstall) xcrun simctl uninstall "$(ensure_booted)" "$BUNDLE" ;;
  *) sed -n '2,15p' "${BASH_SOURCE[0]}"; exit 1 ;;
esac
