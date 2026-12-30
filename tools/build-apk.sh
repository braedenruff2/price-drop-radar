#!/usr/bin/env bash
# Builds dist/PriceDropRadar.apk without Gradle (matches Wellness & Singing Helper):
#   aapt2 -> javac -> d8 -> zip -> zipalign -> apksigner
# Usage:
#   BT=/path/to/build-tools/35.x ANDROID_JAR=/path/to/android-35/android.jar bash tools/build-apk.sh
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD
: "${BT:?set BT to an Android build-tools folder (aapt2, zipalign, lib/d8.jar, lib/apksigner.jar)}"
: "${ANDROID_JAR:?set ANDROID_JAR to platforms/android-35/android.jar}"

OUT=$ROOT/build
CODE=${PDR_CODE:-$(( 10000000 + ($(date -u +%s) - 1767225600) / 60 ))}
NAME=${PDR_NAME:-0.1.$(date -u +%Y%m%d.%H%M)}
KS=${PDR_KEYSTORE:-$ROOT/android/price-drop-radar.keystore}
PASS=${PDR_KEYPASS:-pricedropradar}

rm -rf "$OUT"
mkdir -p "$OUT"/{gen,classes,dex,stage/assets/www}

echo "- resources ($NAME, code $CODE)"
"$BT/aapt2" compile --dir android/res -o "$OUT/res.zip"
"$BT/aapt2" link -I "$ANDROID_JAR" --manifest android/AndroidManifest.xml --java "$OUT/gen" \
  -o "$OUT/base.apk" "$OUT/res.zip" --version-code "$CODE" --version-name "$NAME" --replace-version

echo "- java"
find android/src "$OUT/gen" -name '*.java' > "$OUT/sources.txt"
javac -nowarn -Xlint:-options -encoding UTF-8 -source 8 -target 8 \
  -bootclasspath "$ANDROID_JAR:$BT/core-lambda-stubs.jar" -classpath "$ANDROID_JAR" -d "$OUT/classes" @"$OUT/sources.txt"

echo "- dex"
java -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib "$ANDROID_JAR" \
  --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')

echo "- package"
cp "$OUT/base.apk" "$OUT/unsigned.apk"
cp "$OUT/dex/classes.dex" "$OUT/stage/"
cp -r app/www/* "$OUT/stage/assets/www/"
( cd "$OUT/stage" && zip -q "$OUT/unsigned.apk" classes.dex && zip -q -r "$OUT/unsigned.apk" assets )

"$BT/zipalign" -P 16 -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk" 2>/dev/null || "$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

if [ ! -e "$KS" ] && [ "${PDR_NEW_KEY:-}" != 1 ]; then
  echo "No signing key at $KS. Set PDR_KEYSTORE=<path> or (first-ever build only) PDR_NEW_KEY=1." >&2
  exit 1
fi
if [ ! -e "$KS" ]; then
  keytool -genkeypair -keystore "$KS" -storepass "$PASS" -keypass "$PASS" -alias pdr \
    -keyalg RSA -keysize 2048 -validity 20000 -dname "CN=Price Drop Radar" >/dev/null
  echo "- generated new signing key at $KS (keep it safe in Drive Wellness (private); never commit it)"
fi

mkdir -p dist
java -jar "$BT/lib/apksigner.jar" sign --ks "$KS" --ks-pass "pass:$PASS" --key-pass "pass:$PASS" \
  --out dist/PriceDropRadar.apk "$OUT/aligned.apk"
java -jar "$BT/lib/apksigner.jar" verify dist/PriceDropRadar.apk

echo "$NAME" > dist/version.txt
SIZE=$(stat -c %s dist/PriceDropRadar.apk 2>/dev/null || stat -f %z dist/PriceDropRadar.apk)
printf '{"code": %s, "name": "%s", "size": %s}\n' "$CODE" "$NAME" "$SIZE" > dist/version.json
ls -la dist/PriceDropRadar.apk
