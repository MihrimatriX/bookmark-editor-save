# Chrome Web Mağazası kaydı

Geliştirici panelindeki (https://chrome.google.com/webstore/devconsole) alanlara
yapıştırılacak metinler. Panel bazı alanları İngilizce istediği için iki dil de var.

## Yükleme

1. `node scripts/pack.js` → `dist/bookmark-manager-pro.zip` (CRX değil, mağaza ZIP ister)
2. Panelde "New item" → ZIP'i yükle.
3. Aşağıdaki alanları doldur, görselleri `store/` klasöründen yükle.

Yeni sürümde: `manifest.json` ve `popup.html` altbilgisindeki sürümü birlikte
artır (paketleyici ikisi farklıysa durur), ZIP'i yeniden üret ve "Package" sekmesinden yükle.

## Mağaza kaydı (Store listing)

**Kategori:** Productivity (Üretkenlik) altında panelin sunduğu en yakın alt kategori
**Dil:** Türkçe (arayüz Türkçe)

**Kısa açıklama:** `manifest.json` içindeki `description` kullanılır (en fazla 132 karakter).

**Ayrıntılı açıklama:**

```
Yıllardır biriken yer imlerini toparlar. Hesap istemez, yer imlerinizi hiçbir sunucuya göndermez.

TEMİZLİK
• Tekrarlanan yer imlerini bulur, neyi sileceğini gösterir; en eski kopyayı tutar. Silme geri alınabilir.
• İçi boş klasörleri ayıklar.
• Uzun süredir açmadığınız yer imlerini arşiv klasörüne taşır.

ÖLÜ LİNKLER
• Klasördeki linkleri aynı anda altışar dener.
• Giriş isteyen ya da bot korumalı siteleri ölü saymaz.
• Açılmayanları silmez, "Ölü Linkler" klasörüne taşır: o an kapalı olan bir site geri gelebilir.

DÜZEN
• Klasörü başlığa, siteye ya da tarihe göre kalıcı olarak sıralar.
• Aynı siteden gelen kayıtları alt klasörlerde gruplar.
• Başlıkta, adreste ya da sitede arar; regex destekler.

YEDEK VE TAŞIMA
• Klasör yapısını koruyan HTML yedeği: Chrome, Firefox, Edge ve Safari içe aktarabilir.
• JSON (klasörleriyle), CSV, XML, Markdown ve TXT olarak da dışa aktarır.
• Başka tarayıcıların dosyalarını önizleyerek içe aktarır; aynı adres varsa ne olacağını siz seçersiniz.

DİĞER
• Penceredeki tüm sekmeleri tarihli bir klasöre kaydeder.
• İstatistikler: en çok kayıt tutulan siteler, aylara göre eklenenler, en sık açtıklarınız.
• Açık ve koyu tema.

Açık kaynak (MIT): https://github.com/MihrimatriX/bookmark-editor-save
Kurmadan deneyin: https://mihrimatrix.github.io/bookmark-editor-save/
```

**Görseller:**

| Alan | Dosya |
| --- | --- |
| Store icon (128×128) | `icon.png` |
| Screenshots (1280×800, en az 1) | `store/screenshot-1-list.png` … `store/screenshot-5-stats.png` |
| Small promo tile (440×280) | `store/promo-440x280.png` |

Görselleri yeniden üretmek için: `node store/render.js` (Chrome ve internet gerekir).

**Ana sayfa:** https://mihrimatrix.github.io/bookmark-editor-save/
**Destek:** https://github.com/MihrimatriX/bookmark-editor-save/issues

## Gizlilik sekmesi (Privacy practices)

**Single purpose:**

```
Organize and clean up the user's Chrome bookmarks: remove duplicates, find dead links, sort and group folders, and back up or import bookmarks as files.
```

**Permission justifications:**

| İzin | Justification |
| --- | --- |
| `bookmarks` | Core feature: the extension lists, edits, moves, sorts, de-duplicates, exports and imports the user's bookmarks. |
| `tabs` | Saves the open tabs of the current window as bookmarks and opens bookmarks in new tabs when the user clicks them. Also reads the active tab's title and URL when the user adds the current page. |
| `downloads` | Saves export files (HTML, JSON, CSV, XML, Markdown, TXT) and pages saved with "Live save" to the user's Downloads folder. |
| `favicon` | Shows each site's icon next to its bookmark, from Chrome's local favicon cache. |
| Host permission `<all_urls>` (optional) | Requested at runtime, only when the user starts a link check or "Live save". The link check sends a HEAD/GET request to each bookmark URL in the selected folder to see if it still loads; "Live save" downloads those pages. Requests go only to the user's own bookmark URLs. |

**Remote code:** No, I am not using remote code.

**Data usage:** Web geçmişi (Web history) işaretlenir. Eklenti hiçbir veriyi dışarı
göndermez, ama Google [yalnızca cihazda işlenen verinin de beyan edilmesini](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq/)
ister. Eklenti yer imlerinin adreslerini okur ve kendisinden açılanların başlığını,
açılma sayısını ve zamanını `localStorage`'da tutar. Paneldeki seçeneklerin
açıklamalarını göndermeden önce bir kez daha okuyun.
Üç beyan kutusunun üçü de işaretlenir:

- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** https://mihrimatrix.github.io/bookmark-editor-save/privacy.html
(Sayfa GitHub Pages'te ancak `privacy.html` push edildikten sonra yayında olur.)
