chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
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
    const html = await response.text();

    const sanitizedTitle = title.replace(/[^a-z0-9]/gi, "_").toLowerCase();
    const finalFileName = `${sanitizedTitle}.html`;

    const dataUrl = "data:text/html;charset=utf-8," + encodeURIComponent(html);

    await chrome.downloads.download({
      url: dataUrl,
      filename: finalFileName,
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
