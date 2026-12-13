#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/android-build-env.sh
mkdir -p build
stage=$(mktemp -d build/apk.XXXXXX)
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/classes" "$stage/assets"
cp web/{InkMist.webp,index.html,services.js,scenery.js,dashboard.js,app.js,backup.js,catalog.js,catalog-migration.js,dictionary.js,state.js,study.js,views.js,backup-ui.js,style.css,examples-LICENSE.txt} "$stage/assets/"
cp web/{CET4_T,CET6_T,KaoYan_3_T,Level4luan_2_T,Level8luan_2_T,XDF_CET6_Luan,HongBao_2026}.json "$stage/assets/"
"$tools/aapt2" compile --dir android/res -o "$stage/resources.zip"
"$tools/aapt2" link -o "$stage/base.apk" --manifest android/AndroidManifest.xml -I "$platform" -A "$stage/assets" "$stage/resources.zip"
mapfile -d '' sources < <(find android/src -type f -name '*.java' -print0 | LC_ALL=C sort -z)
javac --release 8 -encoding UTF-8 -Xlint:deprecation,unchecked,-options -classpath "$platform" -d "$stage/classes" "${sources[@]}"
jar --create --file "$stage/classes.jar" --date=2000-01-01T00:00:00Z -C "$stage/classes" .
java -cp "$tools/lib/d8.jar" com.android.tools.r8.D8 --release --min-api "$ANDROID_MIN_API" \
    --lib "$platform" --output "$stage" "$stage/classes.jar"
python3 scripts/package-dex.py "$stage/base.apk" "$stage/classes.dex"
"$tools/zipalign" -f 4 "$stage/base.apk" build/wordleaf-unsigned.apk
"$tools/zipalign" -c 4 build/wordleaf-unsigned.apk
