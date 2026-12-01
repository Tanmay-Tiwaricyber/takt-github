#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
if [[ -z "$SDK" || ! -f "$SDK/platforms/android-34/android.jar" || ! -x "$SDK/build-tools/34.0.0/aapt2" ]]; then
  echo "Install Android SDK platform 34 and build-tools 34.0.0; set ANDROID_SDK_ROOT." >&2
  exit 1
fi
command -v java >/dev/null && command -v javac >/dev/null && command -v keytool >/dev/null || { echo "Install JDK 17 and add it to PATH." >&2; exit 1; }
BT="$SDK/build-tools/34.0.0"
WORK="$ROOT/android-native/build"
mkdir -p "$WORK" "$HOME/.android"
rm -rf "$WORK"/*
mkdir -p "$WORK/assets/web" "$WORK/classes" "$WORK/dex" "$WORK/compiled"
(cd "$ROOT/frontend" && npm ci && npm run build)
cp -R "$ROOT/frontend/out/." "$WORK/assets/web/"
"$BT/aapt2" compile --dir "$ROOT/android-native/res" -o "$WORK/compiled"
"$BT/aapt2" link -o "$WORK/unsigned.apk" -I "$SDK/platforms/android-34/android.jar" --manifest "$ROOT/android-native/AndroidManifest.xml" --min-sdk-version 29 --target-sdk-version 33 -A "$WORK/assets" "$WORK"/compiled/*.flat
javac -source 8 -target 8 -bootclasspath "$SDK/platforms/android-34/android.jar" -d "$WORK/classes" "$ROOT/android-native/src/com/takt/mediaconsole/MainActivity.java"
"$BT/d8" --min-api 29 --lib "$SDK/platforms/android-34/android.jar" --output "$WORK/dex" "$WORK/classes/com/takt/mediaconsole/"*.class
(cd "$WORK/dex" && zip -q "$WORK/unsigned.apk" classes.dex)
"$BT/zipalign" -f 4 "$WORK/unsigned.apk" "$WORK/aligned.apk"
KEYSTORE="$HOME/.android/takt-debug.keystore"
if [[ ! -f "$KEYSTORE" ]]; then
  keytool -genkeypair -keystore "$KEYSTORE" -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=TAKT Debug,O=Android,C=US' >/dev/null
fi
"$BT/apksigner" sign --v4-signing-enabled false --ks "$KEYSTORE" --ks-key-alias androiddebugkey --ks-pass pass:android --key-pass pass:android --out "$ROOT/TAKT-debug.apk" "$WORK/aligned.apk"
"$BT/apksigner" verify --verbose "$ROOT/TAKT-debug.apk"
echo "Built $ROOT/TAKT-debug.apk"
