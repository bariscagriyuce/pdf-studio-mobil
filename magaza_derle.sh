#!/usr/bin/env bash
# Mağaza dosyalarını yerelde (Mac'te) üretir:
#   dist-mobile/magaza/YUCE-PDF-Editor-<sürüm>.ipa  → App Store Connect (Transporter)
#   dist-mobile/magaza/YUCE-PDF-Editor-<sürüm>.aab  → Google Play Console
#   dist-mobile/magaza/YUCE-PDF-Editor-<sürüm>.apk  → doğrudan kurulum (aynı imza)
#
# Gerekenler: Xcode (Apple Distribution sertifikası + Xcode'da oturum açık Apple
# hesabı), Android Studio (JDK ve SDK), Node.js, ANDROID/keystore.properties.
# Kullanım:  bash magaza_derle.sh            (ikisi de)
#            bash magaza_derle.sh ios | android
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$PWD
OUT=$ROOT/dist-mobile/magaza
WHICH=${1:-all}
VERSION=$(node -p 'require("./MOBIL_ORTAK/package.json").version')
mkdir -p "$OUT"
echo "== YUCE PDF EDITOR $VERSION"

echo "== Motor sınaması ve çeviri denetimi"
( cd MOBIL_ORTAK && { [ -d node_modules ] || npm ci --no-audit --no-fund; } && npm run vendor >/dev/null && npm test >/dev/null ) \
  || { echo "HATA: sınamalar başarısız (cd MOBIL_ORTAK && npm test)"; exit 1; }

if [ "$WHICH" = all ] || [ "$WHICH" = ios ]; then
  echo "== iOS: arşiv"
  ARCHIVE=$ROOT/dist-mobile/PDFStudio.xcarchive
  rm -rf "$ARCHIVE" "$ROOT/dist-mobile/ios-appstore"
  # Arşiv imzasız alınır; dışa aktarma adımı Apple Distribution sertifikası ve
  # App Store profiliyle imzalar (geliştirme profili/kayıtlı cihaz gerekmez).
  xcodebuild -project IOS/PDFStudio.xcodeproj -scheme PDFStudio -configuration Release \
    -destination 'generic/platform=iOS' -archivePath "$ARCHIVE" \
    CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO archive > dist-mobile/ios-archive.log 2>&1 \
    || { tail -30 dist-mobile/ios-archive.log; exit 1; }
  echo "== iOS: App Store için imzala ve dışa aktar"
  xcodebuild -exportArchive -archivePath "$ARCHIVE" -exportOptionsPlist IOS/ExportOptions-AppStore.plist \
    -exportPath "$ROOT/dist-mobile/ios-appstore" -allowProvisioningUpdates > dist-mobile/ios-export.log 2>&1 \
    || { tail -30 dist-mobile/ios-export.log; exit 1; }
  cp dist-mobile/ios-appstore/PDFStudio.ipa "$OUT/YUCE-PDF-Editor-$VERSION.ipa"
fi

if [ "$WHICH" = all ] || [ "$WHICH" = android ]; then
  if [ ! -f ANDROID/keystore.properties ]; then
    echo "HATA: ANDROID/keystore.properties yok. ANDROID/README.md → 'Play Store imzası'."
    exit 1
  fi
  export JAVA_HOME=${JAVA_HOME:-"/Applications/Android Studio.app/Contents/jbr/Contents/Home"}
  [ -f ANDROID/local.properties ] || echo "sdk.dir=$HOME/Library/Android/sdk" > ANDROID/local.properties
  echo "== Android: AAB + APK (yükleme anahtarıyla imzalı)"
  ( cd ANDROID && bash gradlew --no-daemon clean bundleRelease assembleRelease > ../dist-mobile/android-build.log 2>&1 ) \
    || { tail -30 dist-mobile/android-build.log; exit 1; }
  cp "ANDROID/app/build/outputs/bundle/release/YUCE-PDF-Editor-$VERSION-release.aab" "$OUT/YUCE-PDF-Editor-$VERSION.aab"
  cp "ANDROID/app/build/outputs/apk/release/YUCE-PDF-Editor-$VERSION-release.apk" "$OUT/YUCE-PDF-Editor-$VERSION.apk"
  # Hata ayıklama anahtarıyla imzalanmış bir paket Play'e yüklenemez: denetle
  if "$JAVA_HOME/bin/keytool" -printcert -jarfile "$OUT/YUCE-PDF-Editor-$VERSION.aab" | grep -q "CN=Android Debug"; then
    echo "HATA: AAB hata ayıklama anahtarıyla imzalandı; keystore.properties'i denetleyin."
    exit 1
  fi
fi

echo "== Hazır:"
ls -lh "$OUT"
