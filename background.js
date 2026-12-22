// "Canlı": seçili klasördeki sayfaları indirir. Popup kapansa da burada devam eder.

// Chrome, yanıtı 30 saniyeyi aşan fetch'te service worker'ı kapatır; ondan önce vazgeç
const PAGE_TIMEOUT = 20000;
const CONCURRENCY = 4;

// Kaydedilebilen içerik türleri ve dosya uzantıları
const EXTENSIONS = {
  "text/html": "html",
  "application/xhtml+xml": "xhtml",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "text/markdown": "md",
  "text/csv": "csv",
  "application/json": "json",
  "application/xml": "xml",
  "text/xml": "xml",
  "application/epub+zip": "epub",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};

let saving = false;

// Node'da (test.js) chrome yoktur; dinleyici yalnızca eklentide kurulur
globalThis.chrome?.runtime?.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action !== "saveLive") return;
  if (saving) {
    sendResponse({ success: false, message: "Önceki kaydetme sürüyor, bitmesini bekleyin." });
    return;
  }
  saving = true;

  (async () => {
    try {
      const bookmarks = (
        await chrome.bookmarks.getChildren(message.folderId)
      ).filter((b) => b.url);
      if (!bookmarks.length) throw new Error("Bu klasörde kaydedilecek sayfa yok.");

      // Hemen yanıt ver: Chrome, 5 dakikayı aşan tek bir istekte worker'ı kapatır.
      // Sonuç, iş bitince saveProgress mesajıyla gider.
      sendResponse({
        success: true,
        message: `${bookmarks.length} sayfa arka planda kaydediliyor, pencereyi kapatabilirsiniz.`,
      });
      await saveAll(bookmarks);
    } catch (error) {
      sendResponse({ success: false, message: error.message });
    } finally {
      saving = false;
    }
  })();
  return true;
});

async function saveAll(bookmarks) {
  const failed = [];
  let saved = 0;

  const report = (extra) => {
    const current = saved + failed.length;
    const left = bookmarks.length - current;
    // Popup kapalıyken kalan sayfa sayısı araç çubuğundaki simgede görünür
    chrome.action.setBadgeText({ text: left ? String(left) : "" });
    // Popup kapalıysa alıcı yoktur; reddedilen promise'i yut
    chrome.runtime
      .sendMessage({ type: "saveProgress", current, total: bookmarks.length, ...extra })
      .catch(() => {});
  };

  report();
  const queue = [...bookmarks];
  const worker = async () => {
    while (queue.length) {
      const bookmark = queue.shift();
      try {
        await savePage(bookmark);
        saved++;
      } catch (error) {
        console.warn("Kaydedilemedi:", bookmark.url, error);
        failed.push(bookmark.title || bookmark.url);
      }
      report();
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  report({ done: true, failed: failed.length, message: summary(saved, failed) });
}

function summary(saved, failed) {
  if (!failed.length) return `${saved} sayfa kaydedildi.`;
  const names = failed.slice(0, 3).join(", ") + (failed.length > 3 ? "…" : "");
  return `${saved} sayfa kaydedildi, ${failed.length} sayfa alınamadı: ${names}`;
}

async function savePage({ url, title }) {
  if (!/^https?:/i.test(url)) throw new Error("web sayfası değil");

  const response = await fetch(url, { signal: AbortSignal.timeout(PAGE_TIMEOUT) });
  // 404/500 sayfası da HTML döner; onu "kaydedildi" saymamak için
  if (!response.ok) throw new Error(`sunucu ${response.status} döndü`);

  const mime = mimeOf(response.headers.get("content-type"));
  const extension = EXTENSIONS[mime];
  if (!extension) throw new Error(`desteklenmeyen dosya türü: ${mime}`);

  // Ham baytlar: sayfa UTF-8 değilse (ör. windows-1254) de bozulmadan kaydedilir.
  // Base64, encodeURIComponent'in Türkçe karakterleri katlayarak şişirmesinden çok daha küçük.
  const bytes = new Uint8Array(await response.arrayBuffer());

  await chrome.downloads.download({
    url: `data:${mime};base64,${toBase64(bytes)}`,
    filename: fileNameFor(title, url, extension),
    saveAs: false,
    conflictAction: "uniquify",
  });
}

// "Text/HTML; charset=utf-8" → "text/html"; başlık yoksa sayfa HTML kabul edilir
function mimeOf(contentType) {
  return (contentType || "text/html").split(";")[0].trim().toLowerCase();
}

// Harf ve rakamlar (Türkçe dahil) kalır, gerisi tek "_" olur.
// Başlık boşsa ya da işe yarar karakter kalmazsa site adı kullanılır.
function fileNameFor(title, url, extension = "html") {
  const clean = (text) =>
    String(text ?? "")
      .replace(/[^\p{L}\p{N}]+/gu, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 100);
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {}
  return `${clean(title) || clean(host) || "sayfa"}.${extension}`;
}

// btoa yalnızca "binary string" alır; büyük sayfada yığın taşmasın diye parça parça çevrilir
function toBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

if (typeof module !== "undefined") {
  module.exports = { fileNameFor, toBase64, mimeOf, summary, EXTENSIONS };
}
