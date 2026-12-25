#!/usr/bin/env bash
# JDK-тесты логики Android-обёртки без JUnit.
#
# Проверяемая логика (адресная политика клиентов, код сопряжения, лимит
# соединений, список хостов) лежит в подпакете ru.zalaweb.tv.core и не зависит
# от Android: эти классы компилируются обычным javac --release 8 (тот же уровень
# языка, что и в build.sh) вместе с тестами из test/, и каждый тест запускается
# через main.
#
# Нужен только JDK:   bash android/test.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
CORE="$ROOT/src/ru/zalaweb/tv/core"
TESTS="$ROOT/test/ru/zalaweb/tv/core"
PACKAGE="ru.zalaweb.tv.core"

# всё, что в core, должно собираться без Android: иначе JDK-тесты его не увидят
leak="$(grep -l -E '^import (android|org[.]json)[.]' "$CORE"/*.java || true)"
if [ -n "$leak" ]; then
  echo "в $PACKAGE есть Android-зависимости, тесты на JDK не соберутся:" >&2
  echo "$leak" >&2
  exit 1
fi

OUT="$(mktemp -d 2>/dev/null || echo "${TMPDIR:-/tmp}/zala-web-jdk-tests.$$")"
mkdir -p "$OUT"
trap 'rm -rf "$OUT"' EXIT

# исходники и вывод — в UTF-8 независимо от локали машины
UTF8=(-encoding UTF-8)
javac --release 8 -Xlint:-options "${UTF8[@]}" -d "$OUT" "$CORE"/*.java "$TESTS"/*.java

status=0
for test in "$TESTS"/*Test.java; do
  java -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 -Dstderr.encoding=UTF-8 \
    -cp "$OUT" "$PACKAGE.$(basename "$test" .java)" || status=1
done

if [ "$status" -ne 0 ]; then
  echo "FAIL: JDK-тесты обёртки ($PACKAGE)" >&2
  exit 1
fi
echo "OK: JDK-тесты обёртки пройдены ($PACKAGE)"
