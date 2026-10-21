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

console.log("OK");
