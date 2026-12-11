// Çalıştır: node test.js — Chrome API gerektirmeyen saf yardımcıların kontrolü
const assert = require("assert");
const BookmarkManager = require("./popup.js");
const m = Object.create(BookmarkManager.prototype);

// CSV: virgül, tırnak ve satır sonu içeren alanlar gidiş-dönüşte bozulmamalı
const tricky = { title: 'a, "b"\nc', url: "https://x.com/?q=1,2", dateAdded: 0 };
const csv = m.generateCSVExport([tricky], true, true);
assert.deepStrictEqual(m.parseCSVImport(csv).bookmarks, [
  { title: tricky.title, url: tricky.url },
]);

// HTML kaçışı: başlıklar sayfaya/dosyaya etiket olarak sızmamalı
assert.strictEqual(m.escapeHtml(`<b x="1">'&`), "&#60;b x=&#34;1&#34;&#62;&#39;&#38;");

// Netscape yedeği: iç içe klasör + kaçış
const html = m.generateNetscapeExport([
  {
    title: "F<1>",
    children: [{ title: "T", url: "https://a.com/?x=1&y=2", dateAdded: 1000 }],
  },
]);
assert.ok(html.includes("<H3 ADD_DATE="));
assert.ok(html.includes(">F&#60;1&#62;</H3>"));
assert.ok(html.includes('HREF="https://a.com/?x=1&#38;y=2" ADD_DATE="1"'));

// Tekrar anahtarı: host harfi, #çapa ve sondaki / fark etmez; www ve protokol fark eder
assert.strictEqual(m.normalizeUrl("https://GitHub.com/"), m.normalizeUrl("https://github.com#top"));
assert.notStrictEqual(m.normalizeUrl("https://www.a.com"), m.normalizeUrl("https://a.com"));
assert.strictEqual(m.normalizeUrl("javascript:void(0)"), "javascript:void(0)");

// İçe aktarma güven sınırı
assert.ok(m.isImportableUrl("https://a.com"));
assert.ok(!m.isImportableUrl("javascript:alert(1)"));

// "Canlı" dosya adları: Türkçe harf kalır, boş başlıkta site adına düşer
const { fileNameFor, toBase64 } = require("./background.js");
assert.strictEqual(fileNameFor("Ölü Linkler: 2026/12", "https://a.com"), "Ölü_Linkler_2026_12.html");
assert.strictEqual(fileNameFor("", "https://www.a.com/x"), "www_a_com.html");
assert.strictEqual(fileNameFor("???", "not a url"), "sayfa.html");

// Base64 parça sınırını (32 KB) aşan, UTF-8 çok baytlı içerik
const page = Buffer.from("<p>çğıöşü</p>".repeat(5000));
assert.strictEqual(toBase64(new Uint8Array(page)), page.toString("base64"));

// Mağaza kısa açıklaması 132 karakterle sınırlı
const manifest = require("./manifest.json");
assert.ok(manifest.description.length <= 132, "manifest açıklaması çok uzun");

console.log("OK");
