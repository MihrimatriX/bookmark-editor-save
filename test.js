// Çalıştır: node test.js — Chrome API gerektirmeyen saf yardımcıların kontrolü
const assert = require("assert");
const BookmarkManager = require("./popup.js");
const m = Object.create(BookmarkManager.prototype);

// CSV: virgül, tırnak ve satır sonu içeren alanlar gidiş-dönüşte bozulmamalı
const tricky = { title: 'a, "b"\nc', url: "https://x.com/?q=1,2", dateAdded: 0 };
const csv = m.generateCSVExport([tricky], { metadata: true });
assert.deepStrictEqual(m.parseCSVImport(csv), [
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

// Tekrar anahtarı: host harfi, boş # ve sondaki / fark etmez; www, sorgu ve # sonrası fark eder
assert.strictEqual(m.normalizeUrl("https://GitHub.com/"), m.normalizeUrl("https://github.com#"));
for (const [a, b] of [
  ["https://www.a.com", "https://a.com"],
  ["https://mail.google.com/mail/u/0/#label/Fatura", "https://mail.google.com/mail/u/0/#label/Is"],
  ["https://docs.google.com/spreadsheets/d/X/edit#gid=0", "https://docs.google.com/spreadsheets/d/X/edit#gid=9"],
  ["https://a.com/?yol=x/", "https://a.com/?yol=x"],
]) {
  assert.notStrictEqual(m.normalizeUrl(a), m.normalizeUrl(b));
}
assert.strictEqual(m.normalizeUrl("javascript:void(0)"), "javascript:void(0)");

// İçe aktarma güven sınırı
assert.ok(m.isImportableUrl("https://a.com"));
assert.ok(!m.isImportableUrl("javascript:alert(1)"));

// Arama Türkçe harflerde büyük/küçük ve aksan ayırmaz; işaretlenirse ayırır
const finds = (title, query, exact = false) =>
  m.searchMatcher(query, { field: "title", exact })({ title, url: "https://x.com" });
for (const [title, query] of [
  ["İstanbul Rehberi", "istanbul"],
  ["Işık Üniversitesi", "ışık"],
  ["ISPARTA", "ısparta"],
  ["GITHUB", "github"],
  ["Öğrenci işleri", "ogrenci"],
]) {
  assert.ok(finds(title, query), `${query} → ${title}`);
}
assert.ok(!finds("İstanbul", "ankara"));
assert.ok(!finds("İstanbul", "istanbul", true));
const regex = m.searchMatcher("^git.*com$", { regex: true });
assert.ok(regex({ title: "Depo", url: "https://www.github.com/x" }), "site adında da aranmalı");
assert.ok(m.searchMatcher("a(", { regex: true })({ title: "a(b" }), "bozuk regex düz metin sayılmalı");

// Sıralama Türkçe alfabeye göre
const order = (type) => m.sortBookmarks(["Çam", "Zil", "Ceviz", "Işık", "İnci"].map((title, i) => ({ title, url: `https://${9 - i}.com`, dateAdded: i })), type).map((b) => b.title);
assert.deepStrictEqual(order("alphabetical"), ["Ceviz", "Çam", "Işık", "İnci", "Zil"]);
assert.deepStrictEqual(order("domain"), ["İnci", "Işık", "Ceviz", "Zil", "Çam"]);
assert.deepStrictEqual(order("date").at(0), "İnci");

// Klasör yapısı: JSON'da iç içe, düz biçimlerde yol olarak; JSON geri okununca aynı ağaç
const tree = [
  {
    title: "Ust",
    children: [
      { title: "B", url: "https://b.com/", dateAdded: 1 },
      { title: "A", url: "https://a.com/", dateAdded: 2 },
      { title: "Alt", children: [{ title: "C", url: "https://c.com/", dateAdded: 3 }] },
    ],
  },
];
const flat = m.flattenWithFolders(tree);
assert.deepStrictEqual(flat.map((b) => b.folder), ["Ust", "Ust", "Ust / Alt"]);
const json = m.generateJSONExport(flat, "Ust", { tree: m.sortTree(tree, "alphabetical") });
const [top] = m.parseJSONImport(json).bookmarks;
assert.deepStrictEqual(top.children.map((c) => c.title), ["Alt", "A", "B"]);
assert.strictEqual(top.children[0].children[0].url, "https://c.com/");
assert.ok(m.generateCSVExport(flat).includes('"Ust / Alt"'));
assert.ok(m.generateXMLExport(flat, "x").includes("<folder>Ust / Alt</folder>"));

// Arşiv: eklentiden açılan yer imi, Chrome'un dateLastUsed'ı boş olsa da "kullanılıyor"
m.usageData = { 7: { lastUsed: "2026-12-01T00:00:00.000Z" } };
assert.strictEqual(m.lastActivity({ id: "7", dateAdded: 1 }), Date.parse("2026-12-01T00:00:00.000Z"));
assert.strictEqual(m.lastActivity({ id: "8", dateAdded: 5, dateLastUsed: 9 }), 9);

// "Canlı" dosya adları: Türkçe harf kalır, boş başlıkta site adına düşer
const { fileNameFor, toBase64, mimeOf, summary, EXTENSIONS } = require("./background.js");
assert.strictEqual(fileNameFor("Rapor", "", EXTENSIONS[mimeOf("Application/PDF; x=1")]), "Rapor.pdf");
assert.strictEqual(EXTENSIONS[mimeOf(null)], "html");
assert.strictEqual(EXTENSIONS[mimeOf("application/x-msdownload")], undefined);
assert.strictEqual(summary(2, ["A"]), "2 sayfa kaydedildi, 1 sayfa alınamadı: A");
assert.strictEqual(fileNameFor("Ölü Linkler: 2026/12", "https://a.com"), "Ölü_Linkler_2026_12.html");
assert.strictEqual(fileNameFor("", "https://www.a.com/x"), "www_a_com.html");
assert.strictEqual(fileNameFor("???", "not a url"), "sayfa.html");

// Base64 parça sınırını (32 KB) aşan, UTF-8 çok baytlı içerik
const page = Buffer.from("<p>çğıöşü</p>".repeat(5000));
assert.strictEqual(toBase64(new Uint8Array(page)), page.toString("base64"));

// CRX3: başlıktaki imza, gömülü açık anahtarla ZIP'i doğrulamalı
const crypto = require("crypto");
const { crx, extensionId } = require("./scripts/crx.js");
const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const zip = Buffer.from("PK sahte zip");
const signed = crx(zip, privateKey);
assert.strictEqual(signed.toString("latin1", 0, 4), "Cr24");
assert.strictEqual(signed.readUInt32LE(4), 3);
const header = signed.subarray(12, 12 + signed.readUInt32LE(8));
assert.ok(signed.subarray(12 + header.length).equals(zip));
const signedData = header.subarray(-18); // SignedData { crx_id (16 bayt) }
const signature = header.subarray(-18 - 4 - 256, -18 - 4); // 4: signed_header_data etiketi + boyu
assert.ok(
  crypto.verify(
    "sha256",
    Buffer.concat([Buffer.from("CRX3 SignedData\0"), Buffer.from([18, 0, 0, 0]), signedData, zip]),
    publicKey,
    signature,
  ),
);
assert.match(extensionId(privateKey), /^[a-p]{32}$/);

// Mağaza kısa açıklaması 132 karakterle sınırlı
const manifest = require("./manifest.json");
assert.ok(manifest.description.length <= 132, "manifest açıklaması çok uzun");

console.log("OK");
