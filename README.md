<p align="center">
  <img src="./icons/icon-192.png" alt="ScratchBox Icon" width="96" height="96">
</p>

<h1 align="center">ScratchBox — Scratch &amp; TurboWarp → HTML5 Studio</h1>

<p align="center">
  <strong>Languages / Diller:</strong>
  <a href="#english">English</a> ·
  <a href="#türkçe">Türkçe</a> ·
  <a href="#deutsch">Deutsch</a> ·
  <a href="#español">Español</a> ·
  <a href="#français">Français</a> ·
  <a href="#azərbaycan-dili">Azərbaycan dili</a>
</p>

---

<a id="english"></a>
## English

ScratchBox is a client-side studio and installable PWA packager for converting Scratch (`.sb3`, `.sb2`, `.sb`) and PenguinMod/TurboWarp (`.pmp`) projects into self-contained offline HTML5 files, lightweight CDN HTML files, or `.zip` web bundles with CK-02 handheld console styling.

### Features

- **Local & Online Project Loading:** Drag-and-drop `.sb3`, `.sb2`, `.sb`, `.pmp`, or `.zip` archives locally in your browser, or load publicly shared projects via Scratch Project ID / URL (`trampoline.turbowarp.org`, `projects.scratch.mit.edu`, `assets.scratch.mit.edu`).
- **Project Inspector & `_twconfig_`:** Summarizes stage resolution, sprite count, costume/sound count, FPS, and detected extensions. Automatically parses TurboWarp `_twconfig_` stage comments.
- **Appearance & Branding:** Customize page title, meta description, favicon (upload or generate from character/symbol), accent color, background (solid, gradient, custom image), mouse cursor (including custom cursor image), and launch/loading screen logo & text.
- **Stage & Engine Options:** Resolution presets including `1920×1080` Full HD, `1280×720`, `2560×1440`, `480×360`, `640×360`, and `1080×1920` vertical; scaling modes, max texture size, FPS (`0 = VSync`), clone limits, compiler, interpolation, high-quality pen, turbo mode, disable fencing, remove misc limits, and warp timer.
- **Controls, Touch & Cloud Variables:** Control bar modes (`top`, `hover`, `hidden`), green flag/stop/pause/fullscreen/FPS HUD toggles, autoplay toggle, custom username, mobile virtual D-Pad + A/B touch controls (`Arrows` / `WASD`), and cloud variables (`local`, `turbowarp`, custom `wss://` server, or `none`).
- **Export Targets:**
  - **Single-file Offline HTML** with embedded TurboWarp Scaffolding v0.4.0 (SHA-384 verified and cached in IndexedDB, with optional music plugin assets).
  - **Lightweight CDN HTML** with SRI-pinned jsDelivr bundle.
  - **Web Package (`.zip`)** containing `index.html`, `scaffolding.js`, `project.sb3`, and optional `favicon.png`.
  - **HTML Source Viewer** modal to inspect and copy generated code.
- **Sandboxed Live Preview:** Runs generated HTML inside an isolated `<iframe sandbox="allow-scripts allow-pointer-lock allow-forms allow-modals">` without `allow-same-origin`.
- **Advanced Customization & Config Import/Export:** Export/import studio settings as JSON, add HTTPS extension URLs, custom CSS, custom JS, and optional unsandboxed extension mode.
- **CK-02 Handheld UI, 6 Languages & PWA:** Power ON/OFF switch with LCD boot animation, automatic browser language detection (`en`, `tr`, `de`, `es`, `fr`, `az`), installable Web App Manifest (with iOS guide), offline banner, and Service Worker shell caching.

### Security & Limits

- Strict ZIP parsing bounds (EOCD, central directory and local header flag parity, encryption/unsupported flag rejection, single-disk check, explicit ZIP64 rejection, CRC32 and decompressed size verification, and ZIP bomb protection).
- Strict format validation: `.sb2` accepts only Scratch 2 `children` archives, `.sb3` accepts only Scratch 3 `targets` archives with exactly one valid Stage, mixed `targets` + `children` payloads are rejected, legacy `.sb` (`ScratchV*`) and `.pmp` remain supported, and invalid files never mutate active state.
- Atomic IndexedDB + memory cache consistency: failed persistent writes/deletes preserve the previous valid cache state (including engine + SHA-384 hash pairs), while environments without `indexedDB` keep session-only memory fallback.
- Security confirmation modal before enabling `customJs` or `unsandboxed: true` from imported JSON configs, with a safe-defaults option that disables risky fields while keeping other settings.
- Streamed response size enforcement (`100 MB` project file, `64 MB` `project.json`, `32 MB` per asset, `100 MB` total assets, `16 MB` engine, `5 MB` images, `2 MB` config JSON), `AbortController` timeouts/cleanup, chunked Base64 export (`Blob` parts), and redirect host/MIME checks.
- Web Crypto SHA-384 integrity verification before caching or running downloaded Scaffolding scripts, SRI tags in CDN HTML exports, HTTPS-only extension prompts, `ws://` blocking on HTTPS pages, `scratchbox-`-scoped SW cache pruning, and strict per-export CSP policies (exported games without `customJs`/`unsandboxed` omit `'unsafe-inline'` in `script-src` and use SHA-256 hashes; host `index.html` retains `'unsafe-inline'` and `'unsafe-eval'` because Chromium inherits host CSP into `blob:` live-preview iframes).

### Scripts

This repository uses **Bun** (`bun.lock`) as its package manager. All scripts defined in `package.json` can be run with Bun:

```bash
bun install
bun run dev      # Start Vite dev server on port 3000
bun run build    # Build production dist/ bundle and generate dist/sw.js
bun run preview  # Preview built dist/ bundle
bun run lint     # TypeScript check (tsc --noEmit)
bun run test     # Run automated unit and build verification tests
```

### Browser Requirements & Known Limitations

- Requires a modern Chromium, Firefox, or Safari browser with ES modules, `DecompressionStream` (`deflate-raw`), `Web Crypto` / `Blob`, and `ServiceWorker` (HTTPS or `localhost`). `CompressionStream` is used for `.zip` bundling with automatic `STORE` fallback.
- Remote loading only works for publicly shared Scratch projects; unshared projects must be loaded locally.
- Local cloud-variable persistence is disabled inside the sandboxed live preview iframe and works in downloaded/hosted HTML exports.
- ZIP64 archives (>4 GiB or >65,535 entries) are not supported.

---

<a id="türkçe"></a>
## Türkçe

ScratchBox; Scratch (`.sb3`, `.sb2`, `.sb`) ve PenguinMod/TurboWarp (`.pmp`) projelerini tamamen tarayıcı içinde tek dosya çevrimdışı HTML5, hafif CDN HTML veya `.zip` web paketine dönüştüren, CK-02 el konsolu tasarımlı bir stüdyo ve kurulabilir PWA uygulamasıdır.

### Özellikler

- **Yerel ve Çevrimiçi Proje Yükleme:** `.sb3`, `.sb2`, `.sb`, `.pmp` veya `.zip` dosyalarını sürükle-bırak ile yerel olarak açın ya da herkese açık projeleri Scratch Proje ID / URL üzerinden (`trampoline.turbowarp.org`, `projects.scratch.mit.edu`, `assets.scratch.mit.edu`) yükleyin.
- **Proje Analizi ve `_twconfig_`:** Sahne çözünürlüğü, kukla, kostüm/ses sayısı, FPS ve eklentileri özetler; `_twconfig_` sahne yorumlarını otomatik algılar.
- **Görünüm ve Markalama:** Sayfa başlığı, meta açıklama, favicon (resim yükleme veya harf/sembolden üretme), vurgu rengi, arka plan (düz renk, gradyan, özel görsel), fare imleci (özel imleç dahil) ve yükleme/başlatma logosu ile metni özelleştirilir.
- **Sahne ve Motor Ayarları:** `1920×1080` Full HD, `1280×720`, `2560×1440`, `480×360`, `640×360` ve `1080×1920` dikey önayarlar; ölçekleme modu, maksimum doku boyutu, FPS (`0 = VSync`), klon limiti, derleyici (compiler), interpolation, yüksek kaliteli kalem, turbo mod, fencing kaldırma, çeşitli sınırları kaldırma ve warp zamanlayıcı.
- **Kontroller, Dokunmatik ve Bulut Değişkenleri:** Kontrol çubuğu modu (`top`, `hover`, `hidden`), bayrak/durdur/duraklat/tam ekran/FPS sayacı, otomatik başlatma, kullanıcı adı, mobil sanal D-Pad ve A/B tuşları (`Ok Tuşları` / `WASD`), bulut değişkenleri (`yerel`, `TurboWarp`, özel `wss://` sunucusu veya `kapalı`).
- **Dışa Aktarım Seçenekleri:**
  - **Tek Dosya Çevrimdışı HTML:** Gömülü TurboWarp Scaffolding v0.4.0 motoru ile (SHA-384 doğrulamalı IndexedDB önbelleği ve isteğe bağlı müzik eklentisi sesleri).
  - **Hafif CDN HTML:** SRI sabitlenmiş jsDelivr paketiyle.
  - **Web Paketi (`.zip`):** `index.html`, `scaffolding.js`, `project.sb3` ve isteğe bağlı `favicon.png` dosyalarıyla.
  - **HTML Kaynak Kodu Görüntüleyici:** Üretilen kodu inceleme ve kopyalama penceresi.
- **İzole Canlı Önizleme:** Üretilen HTML'i `allow-same-origin` olmadan `<iframe sandbox="allow-scripts allow-pointer-lock allow-forms allow-modals">` içinde güvenle çalıştırır.
- **Gelişmiş Özelleştirme ve Ayar Aktarımı:** Ayarları JSON olarak dışa/içe aktarma, HTTPS eklenti URL'leri, özel CSS, özel JS ve isteğe bağlı korumasız (`unsandboxed`) eklenti modu.
- **CK-02 Arayüz, 6 Dil ve PWA:** Güç düğmesi ve LCD açılış animasyonu, otomatik tarayıcı dili algılama (`en`, `tr`, `de`, `es`, `fr`, `az`), kurulabilir PWA manifesti (iOS rehberi dahil), çevrimdışı bildirimi ve Service Worker kabuk önbelleği.

### Güvenlik ve Sınırlar

- Sıkı ZIP ayrıştırma kontrolleri (EOCD, central directory ve local header bayrak eşitliği, şifreli/desteklenmeyen arşiv reddi, tek disk kontrolü, ZIP64 reddi, CRC32 ve açılmış boyut doğrulaması, ZIP bombası koruması).
- Katı format doğrulaması: `.sb2` yalnızca `children` yapısını, `.sb3` yalnızca tam olarak 1 geçerli Stage içeren `targets` yapısını kabul eder; karma `targets` + `children` yapıları reddedilir; `.sb` (`ScratchV*`) ve `.pmp` desteklenir; hatalı dosyalar mevcut state'i bozmaz.
- Atomik IndexedDB + bellek önbelleği tutarlılığı: Başarısız yazma/silme işlemlerinde önceki geçerli önbellek (motor + SHA-384 hash çifti dahil) korunur; `indexedDB` yoksa oturumluk bellek fallback'i çalışır.
- İçe aktarılan JSON ayarlarında `customJs` veya `unsandboxed: true` varsa güvenlik onay penceresi gösterilir; kullanıcı güvenli varsayılanları seçerek diğer ayarları koruyup riskli alanları kapatabilir.
- Akış bazlı boyut sınırları (`100 MB` proje dosyası, `64 MB` `project.json`, `32 MB` tekil varlık, `100 MB` toplam varlık, `16 MB` motor, `5 MB` görseller, `2 MB` JSON ayar), `AbortController` zaman aşımı/temizlik, parçalı Base64 dışa aktarım (`Blob`) ve yönlendirme/MIME kontrolleri.
- İndirilen Scaffolding dosyaları için Web Crypto SHA-384 doğrulaması, CDN export için SRI etiketleri, HTTPS dışı eklenti ve HTTPS sayfasında `ws://` engeli, `scratchbox-` kapsamlı SW önbellek temizliği ve dışa aktarım moduna göre daraltılmış CSP (riskli seçenekler kapalıyken export HTML `script-src` içinde `'unsafe-inline'` kullanmaz ve SHA-256 hash kullanır; host `index.html`, `blob:` önizleme iframe mirası nedeniyle `'unsafe-inline'` ve `'unsafe-eval'` izinlerini korur).

### Komutlar

Bu depo paket yöneticisi olarak **Bun** (`bun.lock`) kullanır:

```bash
bun install
bun run dev      # 3000 portunda Vite geliştirme sunucusu
bun run build    # Production dist/ ve dist/sw.js üretimi
bun run preview  # Derlenmiş dist/ çıktısını önizleme
bun run lint     # TypeScript kontrolü (tsc --noEmit)
bun run test     # Otomatik birim ve derleme doğrulama testleri
```

### Tarayıcı Gereksinimleri ve Bilinen Kısıtlamalar

- Modern Chromium, Firefox veya Safari gerekir (ES modülleri, `DecompressionStream` (`deflate-raw`), `Web Crypto` / `Blob` ve `ServiceWorker`). `.zip` paketlemede `CompressionStream` kullanılır; desteklenmezse otomatik `STORE` fallback'i devreye girer.
- Uzaktan yükleme yalnızca herkese açık (shared) Scratch projeleri için çalışır; paylaşılmamış projeler yerel dosya olarak yüklenmelidir.
- Yerel bulut değişkeni kaydı izole canlı önizleme iframe'inde devre dışıdır; indirilen veya yayınlanan HTML dosyalarında çalışır.
- ZIP64 arşivleri (>4 GiB veya >65.535 kayıt) desteklenmez.

---

<a id="deutsch"></a>
## Deutsch

ScratchBox ist ein clientseitiges Studio und eine installierbare PWA, um Scratch- (`.sb3`, `.sb2`, `.sb`) und PenguinMod/TurboWarp-Projekte (`.pmp`) in eigenständige Offline-HTML5-Dateien, schlanke CDN-HTML-Dateien oder `.zip`-Webpakete im CK-02-Handheld-Design umzuwandeln.

### Funktionen

- **Lokales & Online-Laden:** `.sb3`, `.sb2`, `.sb`, `.pmp` oder `.zip` per Drag-and-Drop lokal laden oder veröffentlichte Projekte über Scratch-ID / URL abrufen.
- **Projektanalyse & `_twconfig_`:** Zeigt Auflösung, Figuren, Kostüme/Klänge, FPS sowie Erweiterungen an und erkennt `_twconfig_`-Bühnenkommentare automatisch.
- **Design & Branding:** Seitentitel, Meta-Beschreibung, Favicon (Upload oder Symbolgenerator), Akzentfarbe, Hintergrund (Farbe, Verlauf, Bild), Mauszeiger sowie Lade-/Startlogo und Text anpassen.
- **Bühne & Engine:** Auflösungs-Presets inklusive `1920×1080` Full HD, `1280×720`, `2560×1440`, `480×360`, `640×360`, `1080×1920`; Skalierungsmodus, max. Texturgröße, FPS (`0 = VSync`), Klonlimit, Compiler, Interpolation, High-Quality-Pen, Turbo-Modus, Disable Fencing, Misc Limits und Warp-Timer.
- **Steuerung, Touch & Cloud:** Steuerleisten-Modi (`top`, `hover`, `hidden`), Flagge/Stopp/Pause/Vollbild/FPS-HUD, Autoplay, Benutzername, virtuelles D-Pad + A/B-Tasten (`Pfeiltasten` / `WASD`) sowie Cloud-Variablen (`local`, `turbowarp`, eigenes `wss://` oder `none`).
- **Exportziele:** Einzeldatei-Offline-HTML (Scaffolding v0.4.0 mit SHA-384-Prüfung & IndexedDB-Cache), leichtes CDN-HTML (SRI-pinned), `.zip`-Webpaket (`index.html`, `scaffolding.js`, `project.sb3`, optional `favicon.png`) und HTML-Quelltext-Ansicht.
- **Isolierte Live-Vorschau:** Ausführung in `<iframe sandbox="allow-scripts allow-pointer-lock allow-forms allow-modals">` ohne `allow-same-origin`.
- **Erweitert & Konfiguration:** JSON-Export/-Import der Einstellungen (mit Sicherheitswarnung für `customJs` und `unsandboxed: true`), HTTPS-Erweiterungs-URLs, eigenes CSS/JS und optionaler Unsandboxed-Modus.
- **CK-02-Oberfläche, 6 Sprachen & PWA:** Power-Schalter mit LCD-Bootanimation, automatische Spracherkennung (`en`, `tr`, `de`, `es`, `fr`, `az`), installierbares Manifest (inkl. iOS-Anleitung), Offline-Banner und Service-Worker-Caching.

### Sicherheit & Grenzen

- Strenge ZIP-Prüfung (EOCD, Header-Flag-Abgleich, Ablehnung verschlüsselter Archive/ZIP64, Single-Disk-Prüfung, CRC32- und Größenprüfung, ZIP-Bomb-Schutz).
- Striktes Format-Checking: `.sb2` erfordert `children`, `.sb3` erfordert `targets` mit genau einer gültigen Stage; gemischte `targets`+`children`-Strukturen werden abgelehnt; `.sb` (`ScratchV*`) und `.pmp` bleiben unterstützt.
- Atomare IndexedDB-/Speicher-Konsistenz (bei Fehlern bleibt der vorherige gültige Zustand erhalten), SHA-384-Integritätsprüfung, Streaming-Größenlimits (`100 MB` Projekt, `64 MB` JSON, `32 MB` Asset, `16 MB` Engine, `5 MB` Bilder, `2 MB` Konfig), HTTPS-Erweiterungsabfragen und gezielte CSP-Richtlinien.

### Skripte (Bun)

```bash
bun install
bun run dev      # Vite-Entwicklungsserver auf Port 3000
bun run build    # Production-Build dist/ und dist/sw.js erstellen
bun run preview  # Gebautes dist/-Paket prüfen
bun run lint     # TypeScript-Prüfung (tsc --noEmit)
bun run test     # Automatisierte Unit- und Build-Tests
```

---

<a id="español"></a>
## Español

ScratchBox es un estudio en el navegador y una PWA instalable para convertir proyectos de Scratch (`.sb3`, `.sb2`, `.sb`) y PenguinMod/TurboWarp (`.pmp`) en archivos HTML5 sin conexión, HTML ligero por CDN o paquetes web `.zip` con estética de consola portátil CK-02.

### Funciones

- **Carga local y en línea:** Arrastra archivos `.sb3`, `.sb2`, `.sb`, `.pmp` o `.zip` localmente o carga proyectos públicos mediante ID / URL de Scratch.
- **Análisis y `_twconfig_`:** Muestra resolución, objetos, disfraces/sonidos, FPS y extensiones; detecta automáticamente comentarios `_twconfig_` del escenario.
- **Apariencia y marca:** Título, meta descripción, favicon (imagen o símbolo generado), color de acento, fondo (sólido, degradado, imagen), cursor personalizado y logotipo/texto de carga.
- **Escenario y motor:** Ajustes rápidos de resolución incluyendo `1920×1080` Full HD, `1280×720`, `2560×1440`, `480×360`, `640×360` y `1080×1920`; escalado, textura máxima, FPS (`0 = VSync`), límite de clones, compilador, interpolación, lápiz HD, modo turbo, sin bordes, sin límites varios y warp timer.
- **Controles, táctil y nube:** Barra de control (`top`, `hover`, `hidden`), bandera/detener/pausa/pantalla completa/FPS, reproducción automática, nombre de usuario, D-Pad y botones A/B táctiles (`Flechas` / `WASD`) y variables en la nube (`local`, `turbowarp`, `wss://` personalizado o `none`).
- **Exportación:** HTML sin conexión en un solo archivo (Scaffolding v0.4.0 con verificación SHA-384 y caché IndexedDB), HTML ligero con CDN (SRI), paquete `.zip` (`index.html`, `scaffolding.js`, `project.sb3`, `favicon.png` opcional) y visor de código fuente HTML.
- **Vista previa aislada:** Ejecución dentro de `<iframe sandbox="allow-scripts allow-pointer-lock allow-forms allow-modals">` sin `allow-same-origin`.
- **Avanzado e importación JSON:** Exportación/importación de configuración (con aviso de seguridad antes de activar `customJs` o `unsandboxed: true`), extensiones HTTPS, CSS/JS personalizado y modo sin sandbox opcional.
- **Interfaz CK-02, 6 idiomas y PWA:** Botón de encendido con animación LCD, detección automática de idioma (`en`, `tr`, `de`, `es`, `fr`, `az`), instalación PWA (con guía para iOS), aviso sin conexión y Service Worker.

### Seguridad y límites

- Validación estricta de ZIP (EOCD, coincidencia de banderas, rechazo de cifrado/ZIP64, disco único, CRC32, tamaños y protección contra bombas ZIP).
- Separación estricta de formatos: `.sb2` solo acepta `children`, `.sb3` solo acepta `targets` con exactamente un escenario válido; se rechazan estructuras mixtas `targets`+`children`; se mantienen `.sb` (`ScratchV*`) y `.pmp`.
- Consistencia atómica entre IndexedDB y caché en memoria, verificación SHA-384, límites de tamaño por flujo (`100 MB` proyecto, `64 MB` JSON, `32 MB` recurso, `16 MB` motor, `5 MB` imágenes, `2 MB` config), confirmación para extensiones HTTPS y CSP estricta en exportaciones estándar.

### Comandos (Bun)

```bash
bun install
bun run dev      # Servidor de desarrollo Vite en el puerto 3000
bun run build    # Compilar dist/ y generar dist/sw.js
bun run preview  # Previsualizar dist/
bun run lint     # Comprobación TypeScript (tsc --noEmit)
bun run test     # Pruebas automatizadas unitarias y de compilación
```

---

<a id="français"></a>
## Français

ScratchBox est un studio côté client et une PWA installable permettant de convertir des projets Scratch (`.sb3`, `.sb2`, `.sb`) et PenguinMod/TurboWarp (`.pmp`) en fichiers HTML5 hors ligne autonomes, fichiers HTML CDN légers ou packs web `.zip` au style de console portable CK-02.

### Fonctionnalités

- **Chargement local et en ligne :** Glissez-déposez des fichiers `.sb3`, `.sb2`, `.sb`, `.pmp` ou `.zip` localement, ou chargez des projets partagés via ID / URL Scratch.
- **Analyse et `_twconfig_` :** Résume la résolution, les lutins, costumes/sons, FPS et extensions, et détecte automatiquement les commentaires `_twconfig_` de la scène.
- **Apparence et personnalisation :** Titre, meta description, favicon (image ou symbole généré), couleur d'accent, arrière-plan (uni, dégradé, image), curseur personnalisé et logo/texte de chargement.
- **Scène et moteur :** Préréglages jusqu'en `1920×1080` Full HD, `1280×720`, `2560×1440`, `480×360`, `640×360` et `1080×1920` ; redimensionnement, taille max des textures, FPS (`0 = VSync`), clones max, compilateur, interpolation, stylo haute qualité, mode turbo, suppression des limites et warp timer.
- **Contrôles, tactile et cloud :** Modes de barre (`top`, `hover`, `hidden`), drapeau/stop/pause/plein écran/FPS, démarrage automatique, nom d'utilisateur, D-Pad + boutons A/B tactiles (`Flèches` / `WASD`) et variables cloud (`local`, `turbowarp`, `wss://` personnalisé ou `none`).
- **Exports :** HTML hors ligne autonome (Scaffolding v0.4.0 vérifié SHA-384 et mis en cache dans IndexedDB), HTML CDN léger (SRI), archive `.zip` (`index.html`, `scaffolding.js`, `project.sb3`, `favicon.png` optionnel) et visionneuse de code source HTML.
- **Aperçu isolé :** Exécution dans un `<iframe sandbox="allow-scripts allow-pointer-lock allow-forms allow-modals">` sans `allow-same-origin`.
- **Avancé et configuration :** Import/export JSON des réglages (avec avertissement de sécurité avant d'activer `customJs` ou `unsandboxed: true`), extensions HTTPS, CSS/JS personnalisé et mode unsandboxed optionnel.
- **Interface CK-02, 6 langues et PWA :** Interrupteur d'alimentation avec animation LCD, détection automatique de langue (`en`, `tr`, `de`, `es`, `fr`, `az`), manifest PWA (guide iOS inclus), bannière hors ligne et Service Worker.

### Sécurité et limites

- Validation ZIP stricte (EOCD, parité des drapeaux, refus des archives chiffrées/ZIP64, disque unique, CRC32, tailles et protection contre les bombes ZIP).
- Séparation stricte des formats : `.sb2` exige `children`, `.sb3` exige `targets` avec exactement une scène valide ; les structures mixtes `targets`+`children` sont rejetées ; `.sb` (`ScratchV*`) et `.pmp` restent pris en charge.
- Cohérence atomique entre IndexedDB et le cache mémoire, vérification d'intégrité SHA-384, limites de taille en streaming (`100 Mo` projet, `64 Mo` JSON, `32 Mo` ressource, `16 Mo` moteur, `5 Mo` images, `2 Mo` config), autorisation explicite des extensions HTTPS et CSP stricte sur les exports par défaut.

### Scripts (Bun)

```bash
bun install
bun run dev      # Démarrer le serveur Vite sur le port 3000
bun run build    # Compiler dist/ et générer dist/sw.js
bun run preview  # Prévisualiser dist/
bun run lint     # Vérification TypeScript (tsc --noEmit)
bun run test     # Lancer les tests unitaires et de build
```

---

<a id="azərbaycan-dili"></a>
## Azərbaycan dili

ScratchBox; Scratch (`.sb3`, `.sb2`, `.sb`) və PenguinMod/TurboWarp (`.pmp`) layihələrini tamamilə brauzer daxilində tək fayllı oflayn HTML5, yüngül CDN HTML və ya `.zip` veb paketinə çevirən, CK-02 əl konsolu dizaynlı studiya və quraşdırıla bilən PWA tətbiqidir.

### Xüsusiyyətlər

- **Yerli və Onlayn Layihə Yükləmə:** `.sb3`, `.sb2`, `.sb`, `.pmp` və ya `.zip` fayllarını sürükləyib-buraxmaqla yerli açın və ya açıq layihələri Scratch Layihə ID / URL ilə yükləyin.
- **Layihə Analizi və `_twconfig_`:** Səhnə ölçüsü, kukla, kostyum/səs sayı, FPS və əlavələri göstərir; `_twconfig_` səhnə şərhlərini avtomatik tanıyır.
- **Görünüş və Brendinq:** Səhifə başlığı, meta təsvir, favicon (şəkil və ya simvoldan yaratma), vurğu rəngi, arxa plan (düz rəng, qradient, şəkil), kursor və yükləmə/başlatma loqosu ilə mətn.
- **Səhnə və Mühərrik Ayarları:** `1920×1080` Full HD, `1280×720`, `2560×1440`, `480×360`, `640×360`, `1080×1920` hazır ölçüləri; miqyaslama, maks. tekstura ölçüsü, FPS (`0 = VSync`), klon limiti, kompilyator, interpolation, yüksək keyfiyyətli qələm, turbo rejim, fencing ləğvi, limitlərin qaldırılması və warp taymer.
- **İdarəetmə, Toxunma və Bulud Dəyişənləri:** İdarəetmə çubuğu (`top`, `hover`, `hidden`), bayraq/dayandır/fasilə/tam ekran/FPS sayğacı, avtobaşlatma, istifadəçi adı, mobil virtual D-Pad + A/B düymələri (`Ox düymələri` / `WASD`), bulud dəyişənləri (`local`, `turbowarp`, xüsusi `wss://` və ya `none`).
- **İxrac Seçimləri:** Tək fayllı oflayn HTML (SHA-384 yoxlanışlı IndexedDB keşləməsi olan TurboWarp Scaffolding v0.4.0 ilə), yüngül CDN HTML (SRI ilə), `.zip` veb paketi (`index.html`, `scaffolding.js`, `project.sb3`, opsional `favicon.png`) və HTML mənbə kodu pəncərəsi.
- **Təcrid Olunmuş Canlı Önizləmə:** Yaradılan HTML `allow-same-origin` olmadan `<iframe sandbox="allow-scripts allow-pointer-lock allow-forms allow-modals">` daxilində işləyir.
- **Qabaqcıl Ayarlar və JSON Köçürmə:** Ayarların JSON ixracı/idxalı (`customJs` və ya `unsandboxed: true` olduqda təhlükəsizlik təsdiqi ilə), HTTPS əlavə URL-ləri, xüsusi CSS/JS və opsional `unsandboxed` rejimi.
- **CK-02 İnterfeys, 6 Dil və PWA:** Güc düyməsi və LCD açılış animasiyası, avtomatik dil seçimi (`en`, `tr`, `de`, `es`, `fr`, `az`), quraşdırıla bilən PWA manifesti (iOS təlimatı ilə), oflayn bildirişi və Service Worker keşləməsi.

### Təhlükəsizlik və Məhdudiyyətlər

- Sərt ZIP yoxlanışı (EOCD, bayraq uyğunluğu, şifrəli/ZIP64 arxivlərin rəddi, tək disk yoxlanışı, CRC32 və ölçü doğrulaması, ZIP bombası müdafiəsi).
- Qəti format doğrulaması: `.sb2` yalnız `children`, `.sb3` yalnız tam 1 etibarlı Stage olan `targets` strukturunu qəbul edir; qarışıq `targets`+`children` rədd edilir; `.sb` (`ScratchV*`) və `.pmp` dəstəyi qorunur.
- Atomik IndexedDB + yaddaş keş tutarlılığı, SHA-384 bütövlük yoxlanışı, axın ölçüsü limitləri (`100 MB` layihə, `64 MB` JSON, `32 MB` resurs, `16 MB` mühərrik, `5 MB` şəkillər, `2 MB` konfiq), HTTPS əlavə təsdiqi və standart ixraclar üçün sərt CSP.

### Əmrlər (Bun)

```bash
bun install
bun run dev      # 3000 portunda Vite development serveri
bun run build    # Production dist/ və dist/sw.js qurulması
bun run preview  # Qurulmuş dist/ nəticəsinə baxış
bun run lint     # TypeScript yoxlanışı (tsc --noEmit)
bun run test     # Avtomatik unit və build testləri
```
