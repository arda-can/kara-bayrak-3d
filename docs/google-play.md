# Google Play'e çıkış (TWA)

Oyun bir web uygulamasıdır (PWA). Android sürümü, onu tam ekran açan ince bir kabuktur:
Trusted Web Activity (TWA). Oyun güncellemeleri GitHub Pages'e gönderildiği anda telefona da gelir.
Play'e yeniden yükleme yalnızca simge, ad gibi kabuk değişikliklerinde gerekir.

## 1. Web sürümünü yayınla (bir kez)

1. GitHub'da depo: **Settings → Pages → Source: GitHub Actions**.
2. `main` dalına her gönderim `.github/workflows/pages.yml` iş akışını çalıştırır:
   - Akdeniz sürümü: `https://arda-can.github.io/kara-bayrak-3d/`
   - Eski Karayip sürümü: `https://arda-can.github.io/kara-bayrak-3d/karayip/`

## 2. Android paketini üret

Gereken: Node 18+, JDK 17. Android SDK'yı Bubblewrap ilk çalıştırmada kendisi indirir.

```bash
npm i -g @bubblewrap/cli
cd android
bubblewrap init --manifest https://arda-can.github.io/kara-bayrak-3d/manifest.webmanifest
#   (sorulara android/twa-manifest.json'daki değerlerle cevap ver; imza anahtarı oluşturulur)
bubblewrap build
#   → app-release-bundle.aab (Play'e yüklenecek), app-release-signed.apk (telefonda deneme)
```

**İmza anahtarını (`kara-bayrak.keystore`) ve şifresini kaybetme, depoya koyma.**
Uygulamayı sonra güncellemek için hep aynı anahtar gerekir.

## 3. Alan adı doğrulaması (adres çubuğunu gizlemek için)

TWA, sitenin uygulamaya ait olduğunu `assetlinks.json` ile kanıtlar. Bu dosya **alan adının kökünde** olmalı:
`https://arda-can.github.io/.well-known/assetlinks.json`. Proje sitesi (`/kara-bayrak-3d/`) bunu sunamaz. İki yol var:

- **Kolay yol:** `arda-can.github.io` adında bir depo aç (kullanıcı sitesi). İçine `.well-known/assetlinks.json` ve boş bir `.nojekyll` koy.
- **Kendi alan adın** varsa Pages'e bağla. O zaman dosya bu depodan da yayınlanabilir.

Dosyanın içeriğini `bubblewrap fingerprint generateAssetLinks` üretir. Play App Signing kullanıyorsan,
Play Console → Kurulum → Uygulama imzalama sayfasındaki SHA-256 parmak izini de ekle.
Doğrulama yoksa oyun yine çalışır, yalnızca üstte ince bir adres çubuğu görünür.

## 4. Play Console

- Geliştirici hesabı (tek seferlik 25 $).
- Yeni uygulama → `app-release-bundle.aab`'yi önce **Dahili test** kanalına yükle ve kendi telefonunda dene (plan adım 9).
- Mağaza kaydı: kısa ve uzun açıklama, 512 px simge (`public/icons/icon-512.png`), 1024×500 öne çıkan görsel, en az 2 yatay ekran görüntüsü.
- İçerik derecelendirme anketi: çizgi film tarzı şiddet (gemi savaşı), kumar yok, kullanıcı etkileşimi yok.
- **Gizlilik politikası:** oyun kişisel veri toplamaz. Kayıt ve isteğe bağlı oynanış kaydı yalnızca cihazdaki `localStorage`'da tutulur. Hazır sayfa: `https://arda-can.github.io/kara-bayrak-3d/gizlilik.html`.
- Veri güvenliği formu: "Veri toplanmıyor, paylaşılmıyor".
