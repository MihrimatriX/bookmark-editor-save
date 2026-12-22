// Bilgisayardaki Chrome'un yolu (store/render.js ve test-chrome.js kullanır).
// Bulunamazsa CHROME ortam değişkeniyle verin.
const fs = require("fs");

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
module.exports = chrome;
