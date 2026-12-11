// Node'da (test.js) chrome yoktur; dinleyici yalnızca eklentide kurulur
globalThis.chrome?.runtime?.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action !== "saveLive") return;

  (async () => {
    try {
      const bookmarks = (
        await chrome.bookmarks.getChildren(message.folderId)
      ).filter((b) => b.url);
      let savedCount = 0;
      let errorCount = 0;
      const results = [];

      for (const bookmark of bookmarks) {
        const result = await savePageContent(bookmark.url, bookmark.title);
        results.push(result);
        if (result.success) savedCount++;
        else errorCount++;

        // Popup kapalıysa alıcı yoktur; reddedilen promise'i yut
        chrome.runtime
          .sendMessage({
            type: "saveProgress",
            current: savedCount + errorCount,
            total: bookmarks.length,
          })
          .catch(() => {});
      }

      sendResponse({
        success: true,
        message: `${savedCount} sayfa kaydedildi, ${errorCount} hata oluştu.`,
        details: results,
      });
    } catch (error) {
      sendResponse({
        success: false,
        message: "İşlem sırasında hata oluştu: " + error.message,
      });
    }
  })();
  return true;
});

async function savePageContent(url, title) {
  if (!/^https?:/i.test(url)) {
    return {
      success: false,
      message: `"${title}" sayfası özel bir URL olduğu için kaydedilemedi.`,
    };
  }

  try {
    const response = await fetch(url);
    // 404/500 sayfası da HTML döner; onu "kaydedildi" saymamak için
    if (!response.ok) throw new Error(`sunucu ${response.status} döndü`);

    // Ham baytlar: sayfa UTF-8 değilse (ör. windows-1254) de bozulmadan kaydedilir.
    // Base64, encodeURIComponent'in Türkçe karakterleri katlayarak şişirmesinden çok daha küçük.
    const bytes = new Uint8Array(await response.arrayBuffer());

    await chrome.downloads.download({
      url: "data:text/html;base64," + toBase64(bytes),
      filename: fileNameFor(title, url),
      saveAs: false,
      conflictAction: "uniquify",
    });

    return { success: true, message: `"${title}" başarıyla kaydedildi.` };
  } catch (error) {
    console.error("İndirme hatası:", error);
    return {
      success: false,
      message: `"${title}" kaydedilirken hata: ${error.message}`,
    };
  }
}

// Harf ve rakamlar (Türkçe dahil) kalır, gerisi tek "_" olur.
// Başlık boşsa ya da işe yarar karakter kalmazsa site adı kullanılır.
function fileNameFor(title, url) {
  const clean = (text) =>
    String(text ?? "")
      .replace(/[^\p{L}\p{N}]+/gu, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 100);
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {}
  return `${clean(title) || clean(host) || "sayfa"}.html`;
}

// btoa yalnızca "binary string" alır; büyük sayfada yığın taşmasın diye parça parça çevrilir
function toBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

if (typeof module !== "undefined") module.exports = { fileNameFor, toBase64 };
