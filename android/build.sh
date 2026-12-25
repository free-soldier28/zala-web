#!/usr/bin/env bash
# Сборка APK-обёртки zala-web для Android TV без Gradle:
# JDK-тесты (test.sh) -> aapt2 (манифест+ресурсы) -> javac -> d8 -> zipalign -> apksigner.
#
# Локально:   bash android/build.sh /opt/android-sdk
# В CI:       KEYSTORE=... KS_PASS=... KS_ALIAS=... VERSION_CODE=... VERSION_NAME=... bash android/build.sh
#             (без KEYSTORE сборка отладочная: debuggable, адрес из extra «url» разрешён)
set -euo pipefail

SDK="${1:-${ANDROID_SDK_ROOT:-${ANDROID_HOME:-/opt/android-sdk}}}"
# d8 из build-tools 34 падает на class-файлах JDK 21 — берём 35, если есть
if [ -d "$SDK/build-tools/35.0.0" ]; then BT="$SDK/build-tools/35.0.0"; else BT="$SDK/build-tools/34.0.0"; fi
PLATFORM="$SDK/platforms/android-34/android.jar"
ROOT="$(cd "$(dirname "$0")" && pwd)"
OUT="$ROOT/build"
APK="$OUT/zala-web-tv.apk"

# 0. JDK-тесты логики обёртки (подпакет core без android-зависимостей) — до сборки
bash "$ROOT/test.sh"

rm -rf "$OUT"
mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/dex"

# 1. ресурсы -> .flat (иконка и баннер лежат в res/ рядом с исходниками)
"$BT/aapt2" compile --dir "$ROOT/res" -o "$OUT/res.zip"

# 2. ссылка манифеста и ресурсов, R.java (+ версия из CI, если задана)
VER_ARGS=()
[ -n "${VERSION_CODE:-}" ] && VER_ARGS+=(--version-code "$VERSION_CODE")
[ -n "${VERSION_NAME:-}" ] && VER_ARGS+=(--version-name "$VERSION_NAME")
# без --replace-version aapt2 игнорирует --version-code/--version-name,
# если в AndroidManifest.xml уже заданы versionCode/versionName
REPLACE_ARGS=()
[ ${#VER_ARGS[@]} -gt 0 ] && REPLACE_ARGS=(--replace-version)
# сборка без ключа (KEYSTORE не задан) — отладочная: помечаем APK как debuggable.
# Только debuggable-сборке разрешён адрес из extra «url» (см. MainActivity)
DEBUG_ARGS=()
[ -z "${KEYSTORE:-}" ] && DEBUG_ARGS=(--debug-mode)
"$BT/aapt2" link \
  "${REPLACE_ARGS[@]}" \
  "${VER_ARGS[@]}" \
  "${DEBUG_ARGS[@]}" \
  -o "$OUT/base.apk" \
  -I "$PLATFORM" \
  --manifest "$ROOT/AndroidManifest.xml" \
  --java "$OUT/gen" \
  "$OUT/res.zip" \
  --auto-add-overlay

# 3. компиляция Java
find "$ROOT/src" "$OUT/gen" -name '*.java' > "$OUT/sources.txt"
javac -source 8 -target 8 -Xlint:-options -bootclasspath "$PLATFORM" -classpath "$PLATFORM" \
  -d "$OUT/classes" @"$OUT/sources.txt"

# 4. dex
mapfile -t CLASSES < <(find "$OUT/classes" -name '*.class')
"$BT/d8" --release --lib "$PLATFORM" --output "$OUT/dex" "${CLASSES[@]}"

# 5. упаковка dex в APK (zip на контейнере может отсутствовать — используем python3)
python3 - "$OUT/base.apk" "$OUT/dex/classes.dex" <<'PY'
import sys, zipfile
apk, dex = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(apk, 'a', zipfile.ZIP_DEFLATED) as z:
    z.write(dex, 'classes.dex')
PY

# 6. выравнивание и подпись. Ключ один и тот же между сборками, иначе APK
#    не встанет обновлением поверх предыдущего (Android сверяет подпись).
KEYSTORE="${KEYSTORE:-$OUT/debug.keystore}"
KS_PASS="${KS_PASS:-android}"
KS_ALIAS="${KS_ALIAS:-zala}"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -keystore "$KEYSTORE" -storepass "$KS_PASS" -keypass "$KS_PASS" \
    -alias "$KS_ALIAS" -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=ZALA Web TV, O=zala-web, C=BY" >/dev/null 2>&1
fi
"$BT/zipalign" -f 4 "$OUT/base.apk" "$OUT/aligned.apk"
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass "pass:$KS_PASS" --key-pass "pass:$KS_PASS" \
  --ks-key-alias "$KS_ALIAS" --out "$APK" "$OUT/aligned.apk"
"$BT/apksigner" verify "$APK"

echo "OK: $APK"
