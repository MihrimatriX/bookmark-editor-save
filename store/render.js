// Chrome Web Mağazası görsellerini yeniden üretir: node store/render.js
// store/shots.html'i yerel bir sunucudan açar, Chrome'u ekransız (headless) çalıştırıp
// her sahnenin ekran görüntüsünü store/ klasörüne yazar. Chrome yolu bulunamazsa
// CHROME ortam değişkeniyle verin. Site simgeleri Google'dan geldiği için internet gerekir.
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");

const root = path.join(__dirname, "..");
const shots = [
  ["screenshot-1-list.png", "list", 1280, 800],
  ["screenshot-2-dead-links.png", "dead", 1280, 800],
  ["screenshot-3-bulk.png", "bulk", 1280, 800],
  ["screenshot-4-export.png", "export", 1280, 800],
  ["screenshot-5-stats.png", "stats", 1280, 800],
  ["promo-440x280.png", "tile", 440, 280],
];

const chrome =
  process.env.CHROME ||
  [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find((p) => fs.existsSync(p));
if (!chrome) {
  console.error("Chrome bulunamadı. Yolunu CHROME ortam değişkeniyle verin.");
  process.exit(1);
}

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
};
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!file.startsWith(root)) return res.writeHead(403).end();
  fs.readFile(file, (err, data) => {
    if (err) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  });
});

const run = (args) =>
  new Promise((resolve, reject) =>
    execFile(chrome, args, { timeout: 60000 }, (err) => (err ? reject(err) : resolve())),
  );

server.listen(0, "127.0.0.1", async () => {
  const { port } = server.address();
  // Ayrı, geçici profil: kullanıcının açık Chrome'una ve verilerine dokunmaz
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "bmp-shots-"));
  try {
    for (const [file, scene, width, height] of shots) {
      const out = path.join(__dirname, file);
      await run([
        "--headless=new",
        `--user-data-dir=${profile}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--hide-scrollbars",
        "--force-device-scale-factor=1",
        `--window-size=${width},${height}`,
        "--virtual-time-budget=8000",
        `--screenshot=${out}`,
        `http://127.0.0.1:${port}/store/shots.html?scene=${scene}`,
      ]);
      const png = fs.readFileSync(out);
      console.log(`${file}: ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    server.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
});
