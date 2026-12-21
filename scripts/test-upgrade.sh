#!/usr/bin/env bash
# Run on an empty, disposable Android emulator. Both app packages and the probe must share a signer.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${OLD_APK:?}" "${NEW_APK:?}" "${TEST_KEYSTORE:?}" "${TEST_STORE_PASS:?}"
source scripts/android-build-env.sh
: "${BASELINE_VERSION:?Set the baseline version used for the fixture}"
device="${ANDROID_SERIAL:?Select a dedicated emulator}"
adb=(adb -s "$device")
[[ $("${adb[@]}" shell getprop ro.kernel.qemu 2>/dev/null | tr -d '\r') == 1 ]] || { echo 'A disposable emulator is required'; exit 1; }
if "${adb[@]}" shell pm list packages | tr -d '\r' | grep -qx 'package:com.wordleaf.study';then echo "Use a clean emulator";exit 1;fi
mkdir -p build
stage=$(mktemp -d build/probe.XXXXXX)
cleanup(){
    status=$?
    if [[ $status != 0 ]]; then
        "${adb[@]}" logcat -d > build/upgrade-logcat.txt || true
        cp "$stage"/*.txt build/ 2>/dev/null || true
    fi
    rm -rf "$stage"
}
trap cleanup EXIT
mkdir "$stage/classes"
javac --release 8 -encoding UTF-8 -cp "$platform" -d "$stage/classes" tests/android/UpgradeProbe.java
jar cf "$stage/classes.jar" -C "$stage/classes" .
java -cp "$tools/lib/d8.jar" com.android.tools.r8.D8 --lib "$platform" --release --min-api "$ANDROID_MIN_API" --output "$stage" "$stage/classes.jar"
"$tools/aapt2" link --manifest tests/android/AndroidManifest.xml -I "$platform" -o "$stage/probe.apk"
python3 scripts/package-dex.py "$stage/probe.apk" "$stage/classes.dex"
"$tools/zipalign" -f 4 "$stage/probe.apk" "$stage/probe-aligned.apk"
java -jar "$tools/lib/apksigner.jar" sign --ks "$TEST_KEYSTORE" --ks-pass env:TEST_STORE_PASS --out "$stage/test.apk" "$stage/probe-aligned.apk"
run_probe(){
 "${adb[@]}" shell am instrument -w -e phase "$1" -e baseline "$BASELINE_VERSION" com.wordleaf.probe/.UpgradeProbe | tr -d '\r' > "$stage/$1.txt"
 cat "$stage/$1.txt"
 grep -q 'status=PASS' "$stage/$1.txt"
}
"${adb[@]}" install "$OLD_APK"
"${adb[@]}" install "$stage/test.apk"
run_probe seed
"${adb[@]}" install -r "$NEW_APK"
run_probe verify
grep -E '^INSTRUMENTATION_RESULT: snapshot=.+' "$stage/seed.txt" > "$stage/seed-snapshot.txt"
grep -E '^INSTRUMENTATION_RESULT: snapshot=.+' "$stage/verify.txt" > "$stage/verify-snapshot.txt"
diff "$stage/seed-snapshot.txt" "$stage/verify-snapshot.txt"
"${adb[@]}" shell am force-stop com.wordleaf.study
run_probe reopen
"${adb[@]}" shell am force-stop com.wordleaf.study
run_probe normal
echo 'Upgrade and cold start preserved the snapshot and the next flashcard.'
