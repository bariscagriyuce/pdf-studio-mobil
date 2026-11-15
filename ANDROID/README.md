# YUCE PDF Düzenleyici — Android

Android 8.0 (API 26) ve üzeri telefon ve tabletler için. Arayüz ve PDF motoru
`../MOBIL_ORTAK` klasöründen gelir (bkz. oradaki README); bu klasör yalnızca
Android kabuğunu içerir.

| Dosya | İş |
|---|---|
| `MainActivity.kt` | WebView, kenardan kenara ekran, geri tuşu, "Birlikte aç" / "Paylaş" |
| `NativeBridge.kt` | dosya açma/kaydetme (Storage Access Framework, kalıcı izinler), paylaşım, yazdırma, pano |
| `WebAssets.kt` | ortak arayüzü `https://appassets.androidplatform.net/assets/www/` altında doğru MIME türleriyle sunar |
| `PdfPrintAdapter.kt` | sistem yazdırma hizmeti |

Uygulama **İnternet izni istemez**; tüm işlemler cihazda yapılır.

## Derleme

Gerekenler: JDK 17+ (Android Studio'nunki yeterli), Android SDK (platform 36), Node.js 20+.
Android Gradle eklentisi 9.x, Gradle 9.5; uygulama API 36'yı hedefler (Google Play şartı).

```bash
cd ../MOBIL_ORTAK && npm install
```

```bash
bash gradlew assembleRelease
```

Çıktı: `app/build/outputs/apk/release/YUCE-PDF-Editor-<sürüm>-release.apk`
(Play Store paketi için `bash gradlew bundleRelease` → `app/build/outputs/bundle/release/…aab`).
Derleme ortak arayüzü `app/src/main/assets/www` içine kendiliğinden kopyalar
(`node` yolda değilse `NODE=/yol/node` verin). Android Studio ile de açılabilir.

> NTFS/FAT disklerde çalıştırma biti tutulmadığı için `./gradlew` yerine
> `bash gradlew` kullanın.

### Play Store imzası

Mağaza kimliği **`com.yuce.pdfeditor`**. `keystore.properties` dosyası (ya da
aynı adlı ortam değişkenleri) yoksa yayın paketi Android hata ayıklama
anahtarıyla imzalanır: telefona doğrudan kurulur, ama Play Store'a yüklenemez.

Yükleme anahtarını (upload key) bir kez oluşturun — parolayı komut sorar:

```bash
"/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/keytool" -genkeypair -v -keystore yuce-pdfeditor-upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
```

Sonra `keystore.properties.example` dosyasını `keystore.properties` adıyla
kopyalayıp iki parolayı yazın. `.jks` ve `keystore.properties` depoya girmez;
**ikisini de güvenli bir yere yedekleyin.** Play Console'da "Play Uygulama
İmzalama" açık olduğundan bu anahtar kaybolursa Google'dan sıfırlama
istenebilir, ama uğraştırır.

Mağaza dosyaları için deponun kökünde:

```bash
bash magaza_derle.sh android
```

GitHub Actions'ta aynı değerler `ANDROID_KEYSTORE_BASE64`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`
depo sırlarıyla verilir.

## Kurulum (telefona)

APK'yı telefona indirip açın; ilk seferde "bilinmeyen kaynaklardan yüklemeye
izin ver" istenir. Ya da USB hata ayıklama açıkken:

```bash
adb install -r YUCE-PDF-Editor-1.1.0.apk
```

## Sürüm

Tek kaynak `../MOBIL_ORTAK/package.json` içindeki `version`dır; `versionCode`
buradan hesaplanır (1.2.3 → 10203). Değiştirmek için:

```bash
node ../MOBIL_ORTAK/scripts/set_version.mjs 1.2.3
```
