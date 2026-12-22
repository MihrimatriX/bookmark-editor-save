// Dağıtım paketlerini hazırlar: node scripts/pack.js
//   dist/bookmark-manager-pro.zip  "Paketlenmemiş öğe yükle" ve Chrome Web Mağazası için
//   dist/bookmark-manager-pro.crx  mağaza dışı kurulum için (imza anahtarı varsa)
// Pakete yalnızca eklentinin çalışması için gereken dosyalar girer; demo, site,
// testler ve mağaza görselleri girmez.
//
// CRX'i imzalayan özel anahtar depoda durmaz: ~/.bookmark-manager-pro/key.pem
// (başka yer için CRX_KEY ortam değişkeni). İlk seferde: node scripts/pack.js --new-key
// Anahtarı yedekleyin. Kaybolursa yeni sürümler farklı bir eklenti sayılır.
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const zlib = require("zlib");
const { crx, extensionId } = require("./crx.js");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file));
const manifest = JSON.parse(read("manifest.json"));

// popup.html demo.js'i yükler; pakette o dosya yok, etiket kalırsa konsolda 404 hatası çıkar
const popup = read("popup.html").toString("utf8");
const demoTag = /[ \t]*<script src="demo\.js"><\/script>\r?\n/;
if (!demoTag.test(popup)) throw new Error("popup.html içinde demo.js etiketi bulunamadı");
// Altbilgideki sürüm elle yazılıyor; manifest ile ayrışmasın
if (!popup.includes(`v${manifest.version}<`)) {
  throw new Error(`popup.html altbilgisindeki sürüm manifest'teki ${manifest.version} değil`);
}

const files = {
  "manifest.json": read("manifest.json"),
  "background.js": read("background.js"),
  "popup.html": Buffer.from(popup.replace(demoTag, "")),
  "popup.css": read("popup.css"),
  "popup.js": read("popup.js"),
  "icon.png": read("icon.png"),
};

// manifest'in gösterdiği her dosya pakette olmalı
const referenced = [
  ...Object.values(manifest.icons || {}),
  ...Object.values(manifest.action?.default_icon || {}),
  manifest.action?.default_popup,
  manifest.background?.service_worker,
].filter(Boolean);
for (const file of referenced) {
  if (!files[file]) throw new Error(`manifest ${file} dosyasını istiyor ama pakette yok`);
}

// Bağımlılıksız, en basit ZIP: her dosya deflate ile sıkıştırılır
function zip(entries) {
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [];
  const directory = [];
  let offset = 0;

  for (const [name, data] of Object.entries(entries)) {
    const nameBytes = Buffer.from(name, "utf8");
    const packed = zlib.deflateRawSync(data, { level: 9 });
    const crc = zlib.crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); // yerel başlık imzası
    local.writeUInt16LE(20, 4); // gereken sürüm 2.0
    local.writeUInt16LE(0x0800, 6); // ad UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); // merkez dizin imzası
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);

    parts.push(local, nameBytes, packed);
    directory.push(central, nameBytes);
    offset += local.length + nameBytes.length + packed.length;
  }

  const directorySize = directory.reduce((sum, b) => sum + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); // dizin sonu imzası
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(directorySize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...directory, end]);
}

const keyFile =
  process.env.CRX_KEY || path.join(os.homedir(), ".bookmark-manager-pro", "key.pem");
if (process.argv.includes("--new-key")) {
  const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  fs.mkdirSync(path.dirname(keyFile), { recursive: true });
  // "wx": var olan anahtarın üzerine asla yazma
  fs.writeFileSync(keyFile, privateKey.export({ type: "pkcs8", format: "pem" }), {
    flag: "wx",
    mode: 0o600,
  });
  console.log(`Yeni imza anahtarı: ${keyFile} (yedekleyin, kimseyle paylaşmayın)`);
}

const out = (extension) => path.join(root, "dist", `bookmark-manager-pro.${extension}`);
const archive = zip(files);
fs.mkdirSync(path.join(root, "dist"), { recursive: true });
fs.writeFileSync(out("zip"), archive);
console.log(`dist/bookmark-manager-pro.zip hazır (v${manifest.version}): ${Object.keys(files).join(", ")}`);

if (fs.existsSync(keyFile)) {
  const key = crypto.createPrivateKey(fs.readFileSync(keyFile));
  fs.writeFileSync(out("crx"), crx(archive, key));
  console.log(`dist/bookmark-manager-pro.crx hazır, eklenti kimliği: ${extensionId(key)}`);
} else {
  fs.rmSync(out("crx"), { force: true }); // eski sürümün CRX'i yeni ZIP'in yanında kalmasın
  console.log(`CRX atlandı: imza anahtarı yok (${keyFile})`);
}
