// Sunucu yanıt verdi ama bizi içeri almadı: giriş isteyen, bot korumalı ya da o an yoğun
// site. Sayfa yerinde duruyor, ölü sayılmaz.
const GUARDED_STATUSES = new Set([401, 402, 403, 406, 407, 429, 451, 503, 999]);

class BookmarkManager {
  constructor() {
    this.initializeElements();
    this.bindEvents();
    this.loadBookmarkFolders().then(() => this.loadBookmarks());
    this.initializeTheme();
    this.initializeSaveLiveButton();
    this.initializeButtons();
  }

  initializeElements() {
    this.folderSelect = document.getElementById("folder-select");
    this.bookmarksContainer = document.querySelector(".bookmarks-container");
    this.progressContainer = document.querySelector(".progress-container");
    this.progressBar = document.querySelector(".progress-fill");
    this.progressText = document.querySelector(".progress-text");
    this.progressCount = document.querySelector(".progress-count");
    this.checkLinksButton = document.getElementById("check-links");
    this.sortType = document.getElementById("sort-type");

    // Klasör araç çubuğu
    this.folderUpBtn = document.getElementById("folder-up");
    this.addPageBtn = document.getElementById("add-page");
    this.newFolderBtn = document.getElementById("new-folder");
    this.openAllBtn = document.getElementById("open-all");

    // Ekle / düzenle penceresi
    this.editor = document.getElementById("editor");
    this.editorHeading = document.getElementById("editor-heading");
    this.editorName = document.getElementById("editor-name");
    this.editorUrlField = document.getElementById("editor-url-field");
    this.editorUrl = document.getElementById("editor-url");
    this.editorParent = document.getElementById("editor-parent");

    // Arama elementleri
    this.searchSection = document.getElementById("search-section");
    this.searchInput = document.getElementById("search-input");
    this.searchBtn = document.getElementById("search-btn");
    this.clearSearchBtn = document.getElementById("clear-search");
    this.searchType = document.getElementById("search-type");
    this.regexSearch = document.getElementById("regex-search");
    this.caseSensitive = document.getElementById("case-sensitive");
    this.searchAll = document.getElementById("search-all");
    this.searchResultsInfo = document.getElementById("search-results-info");
    this.searchCount = document.getElementById("search-count");

    // Toplu işlemler
    this.bulkSection = document.getElementById("bulk-section");
    this.archiveDays = document.getElementById("archive-days");

    // Export/Import elementleri
    this.exportImportPanel = document.getElementById("export-import-panel");
    this.panelTabs = document.querySelectorAll(".panel-tab");
    this.panelContents = document.querySelectorAll(".panel-content");

    // Export elementleri
    this.exportScope = document.getElementById("export-scope");
    this.exportFormat = document.getElementById("export-format");
    this.exportSort = document.getElementById("export-sort");
    this.includeMetadata = document.getElementById("include-metadata");
    this.includeFolders = document.getElementById("include-folders");
    this.includeDomains = document.getElementById("include-domains");
    this.exportPreview = document.getElementById("export-preview");
    this.previewContent = document.getElementById("preview-content");
    this.previewExportBtn = document.getElementById("preview-export");
    this.executeExportBtn = document.getElementById("execute-export");

    // Import elementleri
    this.importFormat = document.getElementById("import-format");
    this.importDestination = document.getElementById("import-destination");
    this.importHandling = document.getElementById("import-handling");
    this.fileDropZone = document.getElementById("file-drop-zone");
    this.importFileInput = document.getElementById("import-file-input");
    this.importPreview = document.getElementById("import-preview");
    this.importStats = document.getElementById("import-stats");
    this.importList = document.getElementById("import-list");
    this.previewImportBtn = document.getElementById("preview-import");
    this.executeImportBtn = document.getElementById("execute-import");

    // İstatistik elementleri
    this.statisticsSection = document.getElementById("statistics-section");
    this.statsTabs = document.querySelectorAll(".stats-tab");
    this.statsPanels = document.querySelectorAll(".stats-panel");

    this.stats = {
      total: document.getElementById("totalLinks"),
      invalid: document.getElementById("invalidLinks"),
      checked: document.getElementById("checkedLinks"),
    };

    // Veri depolama
    this.currentBookmarks = [];
    this.filteredBookmarks = [];
    this.itemsById = new Map();
    this.usageData = this.loadUsageData();
    this.checkResults = new Map(); // yer imi id → link açılıyor mu
  }

  bindEvents() {
    this.checkLinksButton.addEventListener("click", () => this.checkLinks());
    this.folderSelect.addEventListener("change", () => {
      localStorage.setItem("lastFolder", this.folderSelect.value);
      this.loadBookmarks();
    });
    this.sortType.addEventListener("change", () => this.loadBookmarks());

    // Klasör araç çubuğu
    this.folderUpBtn.addEventListener("click", () =>
      this.runSafely(() => this.goUp()),
    );
    this.addPageBtn.addEventListener("click", () =>
      this.runSafely(() => this.addCurrentPage()),
    );
    this.newFolderBtn.addEventListener("click", () =>
      this.runSafely(() => this.createFolder()),
    );
    this.openAllBtn.addEventListener("click", () =>
      this.runSafely(() => this.openAll()),
    );

    // Liste: tek dinleyiciyle aç / düzenle / kopyala / sil
    this.bookmarksContainer.addEventListener("click", (e) => {
      const item = e.target.closest(".bookmark-item");
      if (!item) return;
      const action = e.target.closest("[data-action]")?.dataset.action;
      this.runSafely(() =>
        this.handleItemAction(
          action || "open",
          this.itemsById.get(item.dataset.id),
        ),
      );
    });
    this.bookmarksContainer.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || !e.target.classList.contains("bookmark-item"))
        return;
      this.runSafely(() =>
        this.handleItemAction("open", this.itemsById.get(e.target.dataset.id)),
      );
    });

    // Arama event listener'ları
    this.searchBtn.addEventListener("click", () => this.performSearch());
    this.clearSearchBtn.addEventListener("click", () => this.clearSearch());
    this.searchInput.addEventListener("keypress", (e) => {
      if (e.key === "Enter") this.performSearch();
    });
    this.searchInput.addEventListener("input", () => this.debounceSearch());
    [this.searchType, this.regexSearch, this.caseSensitive, this.searchAll]
      .forEach((el) => el.addEventListener("change", () => this.performSearch()));

    // Toplu işlemler
    this.bulkSection.querySelectorAll("[data-bulk]").forEach((button) =>
      button.addEventListener("click", () =>
        this.runSafely(() => this.runBulk(button.dataset.bulk)),
      ),
    );

    // İstatistik tab'ları için event listener'lar
    this.statsTabs.forEach((tab) => {
      tab.addEventListener("click", () => this.switchStatsTab(tab.dataset.tab));
    });

    // Export/Import panel tab'ları için event listener'lar
    this.panelTabs.forEach((tab) => {
      tab.addEventListener("click", () =>
        this.switchPanelTab(tab.dataset.panel),
      );
    });

    // Export event listener'ları
    this.previewExportBtn.addEventListener("click", () =>
      this.runSafely(() => this.previewExport()),
    );
    this.executeExportBtn.addEventListener("click", () =>
      this.runSafely(() => this.executeExport()),
    );

    // Import event listener'ları
    this.fileDropZone.addEventListener("click", () =>
      this.importFileInput.click(),
    );
    this.fileDropZone.addEventListener("dragover", (e) =>
      this.handleDragOver(e),
    );
    this.fileDropZone.addEventListener("dragleave", (e) =>
      this.handleDragLeave(e),
    );
    this.fileDropZone.addEventListener("drop", (e) => this.handleDrop(e));
    this.importFileInput.addEventListener("change", (e) =>
      this.handleFileSelect(e),
    );
    this.previewImportBtn.addEventListener("click", () => this.previewImport());
    this.executeImportBtn.addEventListener("click", () =>
      this.runSafely(() => this.executeImport()),
    );

    // Yer imleri başka yerden değişirse (Chrome yöneticisi, senkronizasyon) tazele
    [
      "onCreated",
      "onRemoved",
      "onChanged",
      "onMoved",
      "onChildrenReordered",
    ].forEach((event) =>
      chrome.bookmarks[event].addListener(() => {
        clearTimeout(this.refreshTimeout);
        this.refreshTimeout = setTimeout(() => this.refresh(), 300);
      }),
    );

    // Arka plandaki "Canlı" kaydetmenin ilerlemesi
    chrome.runtime.onMessage.addListener((message) => {
      if (message.type !== "saveProgress") return;
      this.updateProgress(
        message.current,
        message.total,
        "Sayfalar kaydediliyor...",
      );
      if (message.done) {
        this.hideProgress();
        this.showStatus(message.message, message.failed ? "warning" : "success");
      }
    });
  }

  // Butonlardan çağrılan async işler: dönen metni başarı, hatayı hata olarak göster.
  // { message, undo } dönerse mesajın yanında "Geri Al" düğmesi çıkar.
  async runSafely(task) {
    try {
      const result = await task();
      const { message, undo } =
        typeof result === "string" ? { message: result } : result || {};
      if (message) this.showStatus(message, "success", undo);
    } catch (error) {
      this.showStatus(error.message || "İşlem başarısız", "error");
    }
  }

  requireFolder() {
    const folderId = this.folderSelect.value;
    if (!folderId || folderId === "0") {
      throw new Error("Lütfen bir klasör seçin!");
    }
    return folderId;
  }

  // Link kontrolü ve "Canlı" başka sitelere istek atar. Bu erişim kurulumda değil,
  // özellik ilk kullanıldığında istenir; Chrome izin zaten verilmişse tekrar sormaz.
  // request() kullanıcı tıklamasının içinde çalışmalı: bu metottan önce await olmamalı.
  async ensureHostAccess() {
    let granted = false;
    try {
      granted = await chrome.permissions.request({ origins: ["<all_urls>"] });
    } catch {
      // izin istenemedi: aşağıdaki mesaj gösterilir
    }
    if (!granted) {
      this.showStatus("Bu özellik için sitelere erişim izni gerekiyor.", "error");
    }
    return granted;
  }

  // Erişilemeyen yer imlerini döndürür; kontrol yapılamadıysa null
  async checkLinks() {
    const folderId = this.folderSelect.value;
    if (!folderId) {
      this.showStatus("Lütfen bir klasör seçin!", "error");
      return null;
    }
    if (this.checking) {
      this.showStatus("Link kontrolü zaten sürüyor", "warning");
      return null;
    }

    this.checking = true;
    try {
      if (!(await this.ensureHostAccess())) return null;
      // Bağlantı yokken her link ölü görünür
      if (!navigator.onLine) throw new Error("İnternet bağlantısı yok");

      const bookmarks = (await this.getBookmarksFromFolder(folderId)).filter(
        (b) => b.url,
      );
      const invalid = [];
      let checkedCount = 0;

      // Önceki kontrolün sonuçlarını sıfırla
      bookmarks.forEach((b) => this.checkResults.delete(b.id));
      this.bookmarksContainer
        .querySelectorAll(".invalid")
        .forEach((item) => item.classList.remove("invalid"));
      this.updateLinkStats();
      this.updateProgress(0, bookmarks.length, "Linkler kontrol ediliyor...");

      // Aynı anda 6 istek: tek tek beklemekten çok hızlı, siteleri de boğmaz
      const queue = [...bookmarks];
      const worker = async () => {
        while (queue.length) {
          const bookmark = queue.shift();
          const alive = await this.checkUrl(bookmark.url);
          this.checkResults.set(bookmark.id, alive);
          if (!alive) {
            invalid.push(bookmark);
            // Geçersiz linki görsel olarak işaretle
            this.bookmarksContainer
              .querySelector(`[data-id="${bookmark.id}"]`)
              ?.classList.add("invalid");
          }
          checkedCount++;
          this.updateLinkStats();
          this.updateProgress(
            checkedCount,
            bookmarks.length,
            "Linkler kontrol ediliyor...",
          );
        }
      };
      await Promise.all(Array.from({ length: 6 }, worker));

      if (!navigator.onLine) {
        bookmarks.forEach((b) => this.checkResults.delete(b.id));
        await this.loadBookmarks();
        throw new Error("Kontrol sırasında internet bağlantısı koptu");
      }

      this.showStatus(
        `${checkedCount} link kontrol edildi, ${invalid.length} geçersiz link bulundu.`,
        invalid.length > 0 ? "warning" : "success",
      );
      return invalid;
    } catch (error) {
      this.showStatus(error.message || "Link kontrolü sırasında hata oluştu", "error");
      return null;
    } finally {
      this.checking = false;
      this.hideProgress();
    }
  }

  async checkUrl(url) {
    // chrome://, javascript: vb. dışarıdan kontrol edilemez
    if (!/^https?:/i.test(url)) return true;
    // Bazı sunucular HEAD'i reddeder (405/403); olmazsa GET ile bir kez daha dene
    for (const method of ["HEAD", "GET"]) {
      try {
        const response = await fetch(url, {
          method,
          signal: AbortSignal.timeout(10000),
        });
        response.body?.cancel().catch(() => {}); // yalnızca durum kodu gerekiyor
        if (response.ok) return true;
        if (method === "GET") return GUARDED_STATUSES.has(response.status);
      } catch {
        // ağ hatası / zaman aşımı: sıradaki yöntemi dene
      }
    }
    return false;
  }

  showStatus(message, type = "success", undo) {
    const status = document.getElementById("status");
    status.textContent = message;
    status.className = "status show " + type;
    if (undo) {
      const button = document.createElement("button");
      button.textContent = "Geri Al";
      button.addEventListener("click", () => this.runSafely(undo), { once: true });
      status.append(button);
    }

    clearTimeout(this.statusTimeout);
    this.statusTimeout = setTimeout(
      () => status.classList.remove("show"),
      undo ? 10000 : 3000,
    );
  }

  updateProgress(current, total, text = "İşleniyor...") {
    const percentage = total ? (current / total) * 100 : 0;
    clearTimeout(this.progressTimeout);
    this.progressContainer.classList.remove("hidden");
    this.progressBar.style.width = `${percentage}%`;
    this.progressText.textContent = text;
    this.progressCount.textContent = `${current}/${total}`;
  }

  // Çubuğun son hali kısa süre görünsün, sonra kaybolsun
  hideProgress() {
    clearTimeout(this.progressTimeout);
    this.progressTimeout = setTimeout(
      () => this.progressContainer.classList.add("hidden"),
      1000,
    );
  }

  async loadBookmarkFolders() {
    try {
      const bookmarkTreeNodes = await this.getBookmarkTree();
      // Eklenti ilk kez açılıyorsa boş liste yerine yer imi çubuğu gelsin
      const selected =
        this.folderSelect.value ||
        (localStorage.getItem("lastFolder") ??
          bookmarkTreeNodes[0]?.children?.[0]?.id ??
          "");
      const editorSelected = this.editorParent.value;
      this.folderSelect.innerHTML = '<option value="">Klasör Seçiniz</option>';
      this.addBookmarkFolders(bookmarkTreeNodes);
      this.folderSelect.value = selected;
      if (!this.folderSelect.value) this.folderSelect.value = ""; // klasör silinmişse

      // Düzenleme penceresinde kök hariç tüm klasörler hedef olabilir
      this.editorParent.innerHTML = this.folderSelect.innerHTML;
      this.editorParent
        .querySelectorAll('option[value=""], option[value="0"]')
        .forEach((option) => option.remove());
      this.editorParent.value = editorSelected;
    } catch (error) {
      console.error("Klasörler yüklenirken hata:", error);
      this.showStatus("Klasörler yüklenemedi", "error");
    }
  }

  getBookmarkTree() {
    return new Promise((resolve) => {
      chrome.bookmarks.getTree((bookmarkTreeNodes) => {
        resolve(bookmarkTreeNodes);
      });
    });
  }

  addBookmarkFolders(nodes, level = 0) {
    nodes.forEach((node) => {
      if (node.children) {
        const option = document.createElement("option");
        option.value = node.id;
        option.textContent =
          "─".repeat(level) + " " + (node.title || "Yer İmleri");
        this.folderSelect.appendChild(option);

        this.addBookmarkFolders(node.children, level + 1);
      }
    });
  }

  async getBookmarksFromFolder(folderId) {
    return new Promise((resolve, reject) => {
      chrome.bookmarks.getChildren(folderId, (bookmarkItems) => {
        if (chrome.runtime.lastError) {
          reject(chrome.runtime.lastError);
          return;
        }
        resolve(bookmarkItems);
      });
    });
  }

  initializeTheme() {
    const savedTheme = localStorage.getItem("theme") || "light";
    document.documentElement.setAttribute("data-theme", savedTheme);

    const themeToggle = document.getElementById("theme-toggle");
    const updateThemeIcon = (theme) => {
      themeToggle.querySelector(".theme-icon").textContent =
        theme === "light" ? "🌓" : "☀️";
    };

    updateThemeIcon(savedTheme);

    themeToggle.addEventListener("click", () => {
      const currentTheme = document.documentElement.getAttribute("data-theme");
      const newTheme = currentTheme === "light" ? "dark" : "light";

      document.documentElement.setAttribute("data-theme", newTheme);
      localStorage.setItem("theme", newTheme);
      updateThemeIcon(newTheme);
    });
  }

  async loadBookmarks() {
    const folderId = this.folderSelect.value;
    try {
      this.currentBookmarks = folderId
        ? await this.getBookmarksFromFolder(folderId)
        : [];
      this.updateLinkStats();
      this.updateStatistics();
      if (this.isSearching()) return this.performSearch();
      this.filteredBookmarks = this.sortBookmarks(
        this.currentBookmarks,
        this.sortType.value,
      );
      this.renderBookmarks(this.filteredBookmarks);
    } catch (error) {
      this.showStatus("Yer imleri yüklenirken hata oluştu", "error");
    }
  }

  async refresh() {
    await this.loadBookmarkFolders();
    await this.loadBookmarks();
  }

  openFolder(id) {
    this.folderSelect.value = id;
    this.folderSelect.dispatchEvent(new Event("change"));
  }

  // Yer imi / klasör işlemleri
  async handleItemAction(action, node) {
    if (!node) return;
    switch (action) {
      case "open":
        if (!node.url) return this.openFolder(node.id);
        if (node.url.startsWith("javascript:")) {
          return "Bookmarklet'ler buradan çalıştırılamaz";
        }
        this.trackBookmarkUsage(node);
        await chrome.tabs.create({ url: node.url });
        return;

      case "copy":
        await navigator.clipboard.writeText(node.url);
        return "URL kopyalandı";

      case "edit": {
        const values = await this.openEditor({
          heading: node.url ? "Yer İmini Düzenle" : "Klasörü Düzenle",
          title: node.title,
          url: node.url,
          parentId: node.parentId,
        });
        if (!values) return;
        await chrome.bookmarks.update(
          node.id,
          node.url
            ? { title: values.title, url: values.url }
            : { title: values.title },
        );
        if (values.url !== node.url) this.checkResults.delete(node.id);
        if (values.parentId !== node.parentId) {
          await chrome.bookmarks.move(node.id, { parentId: values.parentId });
        }
        return "Kaydedildi";
      }

      case "delete": {
        const question = node.url
          ? `"${node.title}" silinsin mi?`
          : `"${node.title}" klasörü ve içindeki her şey silinsin mi?`;
        if (!confirm(question)) return;
        const deleted = await chrome.bookmarks.getSubTree(node.id);
        await (node.url
          ? chrome.bookmarks.remove(node.id)
          : chrome.bookmarks.removeTree(node.id));
        return { message: "Silindi", undo: () => this.restoreNodes(deleted) };
      }
    }
  }

  // Silinenleri eski yerlerine koyar. Küçük sıra önce: sonrakilerin yeri kaymasın.
  // Ekleme tarihi bugün olur, Chrome eskisini yazmaya izin vermiyor.
  async restoreNodes(nodes) {
    for (const node of [...nodes].sort((a, b) => a.index - b.index)) {
      await this.restoreNode(node, node.parentId, node.index);
    }
    return `${nodes.length} öğe geri alındı`;
  }

  async restoreNode({ title, url, children = [] }, parentId, index) {
    const created = await chrome.bookmarks
      .create({ parentId, index, title, url })
      // Bu arada klasör kısaldıysa eski sıra geçersizdir; sona ekle
      .catch(() => chrome.bookmarks.create({ parentId, title, url }));
    for (const child of children) await this.restoreNode(child, created.id);
  }

  async goUp() {
    const folderId = this.folderSelect.value;
    if (!folderId) return;
    const [node] = await chrome.bookmarks.get(folderId);
    if (node.parentId) this.openFolder(node.parentId);
  }

  async addCurrentPage() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url) throw new Error("Aktif sekme bulunamadı");
    const existing = await chrome.bookmarks
      .search({ url: tab.url })
      .catch(() => []);
    const values = await this.openEditor({
      heading: existing.length
        ? `Sayfayı Ekle (zaten ${existing.length} kez kayıtlı)`
        : "Sayfayı Ekle",
      title: tab.title,
      url: tab.url,
      parentId: this.folderSelect.value,
    });
    if (!values) return;
    await chrome.bookmarks.create(values);
    return "Yer imi eklendi";
  }

  async createFolder() {
    const values = await this.openEditor({
      heading: "Yeni Klasör",
      parentId: this.folderSelect.value,
    });
    if (!values) return;
    await chrome.bookmarks.create({
      parentId: values.parentId,
      title: values.title,
    });
    return "Klasör oluşturuldu";
  }

  async openAll() {
    const urls = this.currentBookmarks
      .filter((b) => b.url && !b.url.startsWith("javascript:"))
      .map((b) => b.url);
    if (!urls.length) return "Açılacak yer imi yok";
    if (urls.length > 10 && !confirm(`${urls.length} sekme açılsın mı?`)) return;
    for (const url of urls) await chrome.tabs.create({ url, active: false });
    return `${urls.length} sekme açıldı`;
  }

  // Ekle / düzenle / klasör için ortak pencere; iptalde null döner
  openEditor({ heading, title = "", url, parentId }) {
    const isBookmark = url !== undefined;
    this.editorHeading.textContent = heading;
    this.editorName.value = title;
    this.editorName.required = !isBookmark; // çubukta yalnız simgesi duran yer imleri başlıksızdır
    this.editorUrl.value = url || "";
    this.editorUrl.required = isBookmark;
    this.editorUrlField.classList.toggle("hidden", !isBookmark);
    this.editorParent.value = parentId;
    if (!this.editorParent.value) this.editorParent.selectedIndex = 0;
    this.editor.returnValue = ""; // önceki "ok" kalmasın (Esc ile kapatma)
    this.editor.showModal();

    return new Promise((resolve) => {
      this.editor.addEventListener(
        "close",
        () =>
          resolve(
            this.editor.returnValue === "ok"
              ? {
                  title: this.editorName.value.trim(),
                  ...(isBookmark && { url: this.editorUrl.value.trim() }),
                  parentId: this.editorParent.value,
                }
              : null,
          ),
        { once: true },
      );
    });
  }

  // Arama fonksiyonları
  debounceSearch() {
    clearTimeout(this.searchTimeout);
    this.searchTimeout = setTimeout(() => {
      this.performSearch();
    }, 300);
  }

  isSearching() {
    return (
      !this.searchSection.classList.contains("hidden") &&
      this.searchInput.value.trim() !== ""
    );
  }

  async performSearch() {
    const query = this.searchInput.value.trim();
    if (!query) {
      this.clearSearch();
      return;
    }

    const source = this.searchAll.checked
      ? this.flattenBookmarkTree((await this.getBookmarkTree())[0])
      : this.currentBookmarks;

    const results = source.filter((bookmark) =>
      this.matchesSearch(
        bookmark,
        query,
        this.searchType.value,
        this.regexSearch.checked,
        this.caseSensitive.checked,
      ),
    );

    this.filteredBookmarks = this.sortBookmarks(results, this.sortType.value);
    this.renderBookmarks(this.filteredBookmarks);
    this.updateSearchResults(results.length);
  }

  matchesSearch(bookmark, query, searchType, isRegex, isCaseSensitive) {
    // "g" bayrağı yok: test() lastIndex'i taşır ve sonraki eşleşmeleri atlatır
    const flags = isCaseSensitive ? "" : "i";

    try {
      if (isRegex) {
        const regex = new RegExp(query, flags);
        return this.checkRegexMatch(bookmark, regex, searchType);
      } else {
        const searchQuery = isCaseSensitive ? query : this.foldText(query);
        return this.checkTextMatch(
          bookmark,
          searchQuery,
          searchType,
          isCaseSensitive,
        );
      }
    } catch (error) {
      // Regex hatası durumunda normal arama yap
      const searchQuery = isCaseSensitive ? query : this.foldText(query);
      return this.checkTextMatch(
        bookmark,
        searchQuery,
        searchType,
        isCaseSensitive,
      );
    }
  }

  checkRegexMatch(bookmark, regex, searchType) {
    switch (searchType) {
      case "title":
        return regex.test(bookmark.title);
      case "url":
        return bookmark.url && regex.test(bookmark.url);
      case "domain":
        return bookmark.url && regex.test(this.extractDomain(bookmark.url));
      default:
        return (
          regex.test(bookmark.title) ||
          (bookmark.url && regex.test(bookmark.url)) ||
          (bookmark.url && regex.test(this.extractDomain(bookmark.url)))
        );
    }
  }

  checkTextMatch(bookmark, query, searchType, isCaseSensitive) {
    const title = isCaseSensitive
      ? bookmark.title
      : this.foldText(bookmark.title);
    const url = bookmark.url
      ? isCaseSensitive
        ? bookmark.url
        : this.foldText(bookmark.url)
      : "";
    const domain = bookmark.url
      ? isCaseSensitive
        ? this.extractDomain(bookmark.url)
        : this.foldText(this.extractDomain(bookmark.url))
      : "";

    switch (searchType) {
      case "title":
        return title.includes(query);
      case "url":
        return url.includes(query);
      case "domain":
        return domain.includes(query);
      default:
        return (
          title.includes(query) || url.includes(query) || domain.includes(query)
        );
    }
  }

  // Büyük/küçük harf ve aksan ayırmayan arama: "istanbul" → "İstanbul", "isik" → "Işık".
  // Düz toLowerCase() "İ"yi iki karaktere böler, "I"yı da "ı" yapmaz.
  foldText(text) {
    return text
      .toLocaleLowerCase("tr")
      .replace(/ı/g, "i")
      .normalize("NFD")
      .replace(/\p{M}/gu, "");
  }

  clearSearch() {
    this.searchInput.value = "";
    this.filteredBookmarks = this.sortBookmarks(
      this.currentBookmarks,
      this.sortType.value,
    );
    this.renderBookmarks(this.filteredBookmarks);
    this.searchResultsInfo.classList.add("hidden");
  }

  updateSearchResults(count) {
    this.searchCount.textContent = `${count} sonuç bulundu`;
    this.searchResultsInfo.classList.remove("hidden");
  }

  // Popup küçük: aynı anda tek panel açık kalsın ki liste görünsün
  togglePanel(panel) {
    const opening = panel.classList.contains("hidden");
    [
      this.exportImportPanel,
      this.searchSection,
      this.statisticsSection,
      this.bulkSection,
    ].forEach((p) => p.classList.add("hidden"));
    panel.classList.toggle("hidden", !opening);
    if (this.searchSection.classList.contains("hidden") && this.searchInput.value) {
      this.clearSearch();
    }
    return opening;
  }

  // İstatistik fonksiyonları
  updateStatistics() {
    const bookmarks = this.currentBookmarks.filter((b) => b.url);
    this.updateOverviewStats(bookmarks);
    this.updateDomainStats(bookmarks);
    this.updateDateStats(bookmarks);
    this.updateUsageStats();
  }

  updateOverviewStats(bookmarks) {
    const totalBookmarks = bookmarks.length;
    const uniqueDomains = new Set(
      bookmarks.map((b) => this.extractDomain(b.url)),
    ).size;

    // Ortalama yaş hesaplama
    const now = new Date();
    const totalAge = bookmarks.reduce((sum, bookmark) => {
      const age = now - new Date(bookmark.dateAdded);
      return sum + age;
    }, 0);
    const avgAge = totalBookmarks
      ? Math.round(totalAge / totalBookmarks / (1000 * 60 * 60 * 24))
      : 0;

    // En eski bookmark
    const oldest = bookmarks.reduce(
      (min, b) => Math.min(min, b.dateAdded),
      Infinity,
    );

    document.getElementById("total-bookmarks").textContent = totalBookmarks;
    document.getElementById("unique-domains").textContent = uniqueDomains;
    document.getElementById("avg-age").textContent = `${avgAge} gün`;
    document.getElementById("oldest-bookmark").textContent = totalBookmarks
      ? new Date(oldest).toLocaleDateString("tr-TR")
      : "-";
  }

  updateDomainStats(bookmarks) {
    const sortedDomains = Object.entries(
      this.generateDomainAnalysis(bookmarks).domainCounts,
    ).slice(0, 20); // En çok kullanılan 20 domain

    document.getElementById("domain-stats").innerHTML = sortedDomains
      .map(
        ([domain, count]) => `
      <div class="domain-item">
        <span class="domain-name">${this.escapeHtml(domain)}</span>
        <span class="domain-count">${count}</span>
      </div>
    `,
      )
      .join("");
  }

  updateDateStats(bookmarks) {
    const dateStats = {};
    bookmarks.forEach((bookmark) => {
      const date = new Date(bookmark.dateAdded);
      const year = date.getFullYear();
      const month = date.getMonth() + 1;
      const key = `${year}-${month.toString().padStart(2, "0")}`;
      dateStats[key] = (dateStats[key] || 0) + 1;
    });

    const sortedDates = Object.entries(dateStats)
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 15); // Son 15 ay

    const dateStatsContainer = document.getElementById("date-stats");
    dateStatsContainer.innerHTML = sortedDates
      .map(
        ([date, count]) => `
      <div class="date-item">
        <span class="date-period">${date}</span>
        <span class="date-count">${count}</span>
      </div>
    `,
      )
      .join("");
  }

  // Bu eklentiden açılan yer imlerinin gerçek tıklama sayıları
  updateUsageStats() {
    const usageStats = Object.values(this.usageData)
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    document.getElementById("usage-stats").innerHTML = usageStats.length
      ? usageStats
          .map(
            ({ title, count }) => `
      <div class="usage-item">
        <span class="usage-title">${this.escapeHtml(title || "?")}</span>
        <span class="usage-count">${count}</span>
      </div>
    `,
          )
          .join("")
      : '<div class="usage-item"><span class="usage-title">Henüz bu eklentiden açılan yer imi yok</span></div>';
  }

  switchStatsTab(tabName) {
    // Tab'ları güncelle
    this.statsTabs.forEach((tab) => {
      tab.classList.toggle("active", tab.dataset.tab === tabName);
    });

    // Panel'leri güncelle
    this.statsPanels.forEach((panel) => {
      panel.classList.toggle("active", panel.id === `${tabName}-panel`);
    });
  }

  // Kullanım verisi yönetimi
  loadUsageData() {
    try {
      const data = localStorage.getItem("bookmarkUsageData");
      return data ? JSON.parse(data) : {};
    } catch {
      return {};
    }
  }

  saveUsageData() {
    try {
      localStorage.setItem("bookmarkUsageData", JSON.stringify(this.usageData));
    } catch (error) {
      console.error("Kullanım verisi kaydedilemedi:", error);
    }
  }

  trackBookmarkUsage(bookmark) {
    const entry = (this.usageData[bookmark.id] ||= { count: 0, lastUsed: null });
    entry.count++;
    entry.lastUsed = new Date().toISOString();
    entry.title = bookmark.title;
    this.saveUsageData();
  }

  // Toplu işlemler
  async runBulk(operation) {
    switch (operation) {
      case "global-duplicates":
        return this.removeDuplicates(
          this.flattenBookmarkTree((await this.getBookmarkTree())[0]),
        );
      case "empty-folders":
        return this.removeEmptyFolders();
      case "dead-links":
        return this.isolateDeadLinks(this.requireFolder());
      case "group-domain":
        return this.groupByDomain(this.requireFolder());
      case "sort-folder":
        return this.sortFolder(this.requireFolder());
      case "archive":
        return this.archiveUnused(this.requireFolder());
    }
  }

  // Tekrar tespitinde "aynı sayfa" sayılacak URL'lerin ortak anahtarı.
  // Tekrarları Sil, Tüm Tekrarlar ve içe aktarmadaki çakışma kontrolü bunu kullanır.
  // Güvenli taraf: yalnızca host harfi, boş # ve sondaki / yok sayılır.
  // www, http/https, utm_* ve # sonrası farklı sayfa sayılır (yanlışlıkla silmemek için):
  // Gmail etiketleri, Google Tablolar sayfaları ve birçok uygulama adresi # ile ayrılır.
  normalizeUrl(url) {
    try {
      const u = new URL(url);
      if (u.hash) return u.href;
      u.hash = ""; // "sayfa#" → "sayfa"
      return u.search ? u.href : u.href.replace(/\/$/, "");
    } catch {
      return url; // javascript: vb. ayrıştırılamayanlar olduğu gibi
    }
  }

  // Her URL'nin en eski kopyası kalır, diğerleri silinir
  async removeDuplicates(bookmarks) {
    const seen = new Set();
    const duplicates = [];
    const oldestFirst = bookmarks
      .filter((b) => b.url && !b.unmodifiable) // kurum yöneticisinin eklediği silinemez
      .sort((a, b) => a.dateAdded - b.dateAdded);
    for (const bookmark of oldestFirst) {
      const key = this.normalizeUrl(bookmark.url);
      if (seen.has(key)) duplicates.push(bookmark);
      else seen.add(key);
    }

    if (!duplicates.length) return "Tekrarlanan yer imi yok";
    if (
      !confirm(
        `${duplicates.length} tekrarlanan yer imi silinsin mi? En eski kopyalar kalır.\n\n${this.listTitles(duplicates)}`,
      )
    ) {
      return;
    }
    for (const bookmark of duplicates) await chrome.bookmarks.remove(bookmark.id);
    return {
      message: `${duplicates.length} tekrarlanan yer imi silindi`,
      undo: () => this.restoreNodes(duplicates),
    };
  }

  // Onay pencereleri için: ne silineceği sayıdan değil, addan anlaşılsın
  listTitles(nodes, max = 8) {
    const lines = nodes
      .slice(0, max)
      .map((n) => `• ${(n.title || n.url || "Adsız klasör").slice(0, 60)}`);
    if (nodes.length > max) lines.push(`… ve ${nodes.length - max} tane daha`);
    return lines.join("\n");
  }

  async removeEmptyFolders() {
    const [root] = await this.getBookmarkTree();
    const empty = [];
    // Alttan üste gez: içinde yalnızca boş klasör olan klasör de boştur.
    // Kök (0) ve ana klasörler (Yer imi çubuğu, Diğer...) silinemez → depth > 1
    const visit = (node, depth) => {
      if (node.url) return false;
      const isEmpty = node.children
        .map((child) => visit(child, depth + 1))
        .every(Boolean);
      if (isEmpty && depth > 1) empty.push(node);
      return isEmpty;
    };
    visit(root, 0);

    if (!empty.length) return "Boş klasör yok";
    if (
      !confirm(`${empty.length} boş klasör silinsin mi?\n\n${this.listTitles(empty)}`)
    ) {
      return;
    }
    for (const folder of empty) await chrome.bookmarks.remove(folder.id);
    return `${empty.length} boş klasör silindi`;
  }

  // Silmek yerine taşır: geçici olarak kapalı siteler de "ölü" görünebilir
  async isolateDeadLinks(folderId) {
    const invalid = await this.checkLinks();
    if (!invalid) return; // sebebi checkLinks zaten gösterdi
    if (!invalid.length) return "Ölü link bulunamadı";
    const links = this.currentBookmarks.filter((b) => b.url).length;
    const warning =
      invalid.length > 1 && invalid.length === links
        ? "Hiçbir link açılmadı, internet bağlantınızda sorun olabilir.\n\n"
        : "";
    if (
      !confirm(
        `${warning}${invalid.length} erişilemeyen link "Ölü Linkler" klasörüne taşınsın mı?\n\n${this.listTitles(invalid)}`,
      )
    ) {
      return;
    }
    const folder = await this.findOrCreateFolder(folderId, "💀 Ölü Linkler");
    for (const bookmark of invalid) {
      await chrome.bookmarks.move(bookmark.id, { parentId: folder.id });
    }
    return `${invalid.length} link "Ölü Linkler" klasörüne taşındı`;
  }

  // Aynı domainden 2+ yer imi varsa domain adlı alt klasöre taşır
  async groupByDomain(folderId) {
    const groups = new Map();
    for (const bookmark of await this.getBookmarksFromFolder(folderId)) {
      // javascript:, file: vb. adreslerin sitesi yoktur
      if (!/^https?:/i.test(bookmark.url || "")) continue;
      const domain = this.extractDomain(bookmark.url);
      groups.set(domain, [...(groups.get(domain) || []), bookmark]);
    }

    let moved = 0;
    for (const [domain, items] of groups) {
      if (items.length < 2) continue;
      const folder = await this.findOrCreateFolder(folderId, domain);
      for (const bookmark of items) {
        await chrome.bookmarks.move(bookmark.id, { parentId: folder.id });
      }
      moved += items.length;
    }
    return moved
      ? `${moved} yer imi domain klasörlerine taşındı`
      : "Gruplanacak yer imi yok (aynı domainden en az 2 gerekli)";
  }

  // Görünümdeki sıralamayı Chrome'a kalıcı yazar (klasörler üstte)
  async sortFolder(folderId) {
    const children = await this.getBookmarksFromFolder(folderId);
    const sorted = [
      ...this.sortBookmarks(children.filter((c) => !c.url), "alphabetical"),
      ...this.sortBookmarks(children.filter((c) => c.url), this.sortType.value),
    ];
    // Sırayla 0,1,2... konumuna taşı: her öğe hep daha alttan yukarı gelir
    for (let i = 0; i < sorted.length; i++) {
      await chrome.bookmarks.move(sorted[i].id, { parentId: folderId, index: i });
    }
    return `${sorted.length} öğe kalıcı olarak sıralandı`;
  }

  // N gündür açılmamış yer imleri. Chrome'un dateLastUsed'ı (114+) bu eklentiden
  // açılanları saymaz, onun için kendi kaydımıza da bakılır.
  async archiveUnused(folderId) {
    const days = Number(this.archiveDays.value) || 365;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const old = (await this.getBookmarksFromFolder(folderId)).filter(
      (b) => b.url && this.lastActivity(b) < cutoff,
    );
    if (!old.length) return `${days} gündür açılmamış yer imi yok`;
    const folder = await this.findOrCreateFolder(folderId, "🗄️ Arşiv");
    for (const bookmark of old) {
      await chrome.bookmarks.move(bookmark.id, { parentId: folder.id });
    }
    return `${old.length} yer imi arşive taşındı`;
  }

  lastActivity(bookmark) {
    const opened = Date.parse(this.usageData[bookmark.id]?.lastUsed) || 0;
    return Math.max(bookmark.dateAdded || 0, bookmark.dateLastUsed || 0, opened);
  }

  async findOrCreateFolder(parentId, title) {
    const children = await this.getBookmarksFromFolder(parentId);
    return (
      children.find((c) => !c.url && c.title === title) ||
      chrome.bookmarks.create({ parentId, title })
    );
  }

  // Export/Import Panel Yönetimi
  switchPanelTab(panelName) {
    // Tab'ları güncelle
    this.panelTabs.forEach((tab) => {
      tab.classList.toggle("active", tab.dataset.panel === panelName);
    });

    // Panel'leri güncelle
    this.panelContents.forEach((panel) => {
      panel.classList.toggle("active", panel.id === `${panelName}-panel`);
    });
  }

  // Export Fonksiyonları
  async previewExport() {
    const { content } = await this.buildExport();
    // İlk 500 karakteri göster
    this.previewContent.textContent =
      content.length > 500 ? content.substring(0, 500) + "..." : content;
    this.exportPreview.classList.remove("hidden");
  }

  async executeExport() {
    const format = this.exportFormat.value;
    const { content, count } = await this.buildExport();

    const timestamp = new Date().toISOString().split("T")[0];
    const fileName = `bookmarks_${this.exportScope.value}_${this.exportSort.value}_${timestamp}.${this.getFileExtension(format)}`;
    const blob = new Blob([content], { type: this.getMimeType(format) });

    await chrome.downloads.download({
      url: URL.createObjectURL(blob),
      filename: fileName,
      saveAs: false,
    });

    return `${count} bookmark ${format.toUpperCase()} formatında dışa aktarıldı!`;
  }

  async buildExport() {
    const format = this.exportFormat.value;
    const sort = this.exportSort.value;
    const withFolders = this.includeFolders.checked;
    const tree = await this.getExportTree();
    const bookmarks = this.sortBookmarks(
      withFolders
        ? this.flattenWithFolders(tree)
        : this.flattenBookmarkTree({ children: tree }),
      sort,
    );
    const content =
      format === "netscape"
        ? this.generateNetscapeExport(withFolders ? tree : bookmarks)
        : this.generateExportContent(
            bookmarks,
            format,
            this.getExportName(this.exportScope.value),
            withFolders ? this.sortTree(tree, sort) : bookmarks,
          );
    return { content, count: bookmarks.length };
  }

  // Düz biçimler için: her yer imine bulunduğu klasörün yolunu ekler
  flattenWithFolders(nodes, path = []) {
    return nodes.flatMap((node) =>
      node.url
        ? [{ ...node, folder: path.join(" / ") }]
        : this.flattenWithFolders(node.children || [], [
            ...path,
            node.title || "Yer İmleri",
          ]),
    );
  }

  // Her klasörün içi kendi arasında sıralanır; alt klasörler üstte, Chrome sırasıyla
  sortTree(nodes, sortType) {
    return [
      ...nodes
        .filter((n) => !n.url)
        .map((n) => ({ ...n, children: this.sortTree(n.children || [], sortType) })),
      ...this.sortBookmarks(nodes.filter((n) => n.url), sortType),
    ];
  }

  // Seçili kapsamın ağacı (klasörler dahil); düz formatlar bunu düzleştirir
  async getExportTree() {
    switch (this.exportScope.value) {
      case "all":
        return (await this.getBookmarkTree())[0].children;
      case "filtered":
        return this.filteredBookmarks.filter((b) => b.url);
      default:
        return chrome.bookmarks.getSubTree(this.requireFolder());
    }
  }

  getExportName(scope) {
    switch (scope) {
      case "current":
        return (
          // Listedeki "── " girintisi dosyaya geçmesin
          this.folderSelect.options[this.folderSelect.selectedIndex]?.text.replace(
            /^[─\s]+/,
            "",
          ) || "Seçili Klasör"
        );
      case "all":
        return "Tüm Bookmarklar";
      case "filtered":
        return "Filtrelenmiş Sonuçlar";
      default:
        return "Bookmarklar";
    }
  }

  flattenBookmarkTree(node, result = []) {
    if (node.children) {
      for (const child of node.children) {
        if (child.url) {
          result.push(child);
        }
        this.flattenBookmarkTree(child, result);
      }
    }
    return result;
  }

  escapeHtml(value) {
    return String(value ?? "").replace(
      /[&<>"']/g,
      (c) => `&#${c.charCodeAt(0)};`,
    );
  }

  // Gelişmiş Export Formatları
  // tree yalnızca JSON'da kullanılır; diğer biçimler klasörü b.folder'dan yazar
  generateExportContent(bookmarks, format, folderName, tree = bookmarks) {
    const exportDate = new Date().toISOString();
    const includeMetadata = this.includeMetadata?.checked;
    const includeDomains = this.includeDomains?.checked;

    switch (format) {
      case "json":
        return this.generateJSONExport(
          bookmarks,
          folderName,
          exportDate,
          includeMetadata,
          includeDomains,
          tree,
        );

      case "html":
        return this.generateHTMLExport(bookmarks, folderName, exportDate);

      case "csv":
        return this.generateCSVExport(
          bookmarks,
          includeMetadata,
          includeDomains,
        );

      case "txt":
        return this.generateTXTExport(bookmarks);

      case "xml":
        return this.generateXMLExport(bookmarks, folderName, exportDate);

      case "markdown":
        return this.generateMarkdownExport(bookmarks, folderName, exportDate);

      default:
        return JSON.stringify(bookmarks, null, 2);
    }
  }

  // Chrome/Firefox/Edge/Safari'nin "Yer işaretlerini içe aktar" ile okuduğu format
  generateNetscapeExport(nodes) {
    return `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<!-- This is an automatically generated file. -->
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
${this.toNetscape(nodes, "    ")}
</DL><p>
`;
  }

  toNetscape(nodes, indent) {
    const e = (v) => this.escapeHtml(v);
    return nodes
      .map((node) => {
        const added = Math.floor((node.dateAdded || Date.now()) / 1000);
        return node.url
          ? `${indent}<DT><A HREF="${e(node.url)}" ADD_DATE="${added}">${e(node.title)}</A>`
          : `${indent}<DT><H3 ADD_DATE="${added}">${e(node.title)}</H3>\n${indent}<DL><p>\n${this.toNetscape(node.children || [], indent + "    ")}\n${indent}</DL><p>`;
      })
      .join("\n");
  }

  generateJSONExport(
    bookmarks,
    folderName,
    exportDate,
    includeMetadata,
    includeDomains,
    tree = bookmarks,
  ) {
    // Klasör { title, children } olur; içe aktarma bu yapıyı geri kurar
    const toItems = (nodes) =>
      nodes.map((b) => {
        if (b.children) return { title: b.title, children: toItems(b.children) };

        const bookmark = {
          title: b.title,
          url: b.url,
          dateAdded: new Date(b.dateAdded).toISOString(),
        };

        if (includeMetadata) {
          bookmark.id = b.id;
          bookmark.parentId = b.parentId;
        }

        if (includeDomains && b.url) {
          bookmark.domain = this.extractDomain(b.url);
        }

        return bookmark;
      });

    const exportData = {
      folderName: folderName,
      exportDate: exportDate,
      totalCount: bookmarks.length,
      bookmarks: toItems(tree),
    };

    if (includeDomains) {
      exportData.domainAnalysis = this.generateDomainAnalysis(bookmarks);
    }

    return JSON.stringify(exportData, null, 2);
  }

  generateHTMLExport(bookmarks, folderName, exportDate) {
    const domainAnalysis = this.generateDomainAnalysis(bookmarks);
    const e = (v) => this.escapeHtml(v);

    return `<!DOCTYPE html>
<html lang="tr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${e(folderName)} - Yer İmleri</title>
    <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; margin: 20px; background: #f5f5f5; }
        .container { max-width: 1200px; margin: 0 auto; background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
        .header { border-bottom: 2px solid #4CAF50; padding-bottom: 15px; margin-bottom: 20px; }
        .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 15px; margin-bottom: 20px; }
        .stat-card { background: #f8f9fa; padding: 15px; border-radius: 6px; text-align: center; border-left: 4px solid #4CAF50; }
        .stat-value { font-size: 24px; font-weight: bold; color: #4CAF50; }
        .stat-label { font-size: 12px; color: #666; margin-top: 5px; }
        .bookmark { margin: 10px 0; padding: 15px; border-left: 3px solid #4CAF50; background: #f9f9f9; border-radius: 4px; }
        .bookmark:hover { background: #e8f5e8; }
        .title { font-weight: bold; font-size: 16px; margin-bottom: 5px; }
        .title a { color: inherit; text-decoration: none; }
        .url { color: #666; font-size: 14px; margin-bottom: 3px; word-break: break-all; }
        .domain { color: #4CAF50; font-size: 12px; font-weight: 500; }
        .date { color: #999; font-size: 11px; }
        .domain-stats { margin-top: 20px; }
        .domain-item { display: flex; justify-content: space-between; padding: 8px 12px; background: #f8f9fa; margin: 5px 0; border-radius: 4px; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>${e(folderName)}</h1>
            <p>Dışa aktarma tarihi: ${new Date(exportDate).toLocaleDateString("tr-TR")}</p>
        </div>

        <div class="stats">
            <div class="stat-card">
                <div class="stat-value">${bookmarks.length}</div>
                <div class="stat-label">Toplam Bookmark</div>
            </div>
            <div class="stat-card">
                <div class="stat-value">${domainAnalysis.uniqueDomains}</div>
                <div class="stat-label">Benzersiz Domain</div>
            </div>
            <div class="stat-card">
                <div class="stat-value">${e(domainAnalysis.topDomain)}</div>
                <div class="stat-label">En Çok Kullanılan</div>
            </div>
            <div class="stat-card">
                <div class="stat-value">${domainAnalysis.topCount}</div>
                <div class="stat-label">En Çok Sayı</div>
            </div>
        </div>

        ${bookmarks
          .map(
            (b) => `
            <div class="bookmark">
                <div class="title"><a href="${e(b.url)}">${e(b.title)}</a></div>
                <div class="url">${e(b.url)}</div>
                <div class="domain">${e(this.extractDomain(b.url))}</div>
                ${b.folder ? `<div class="date">📁 ${e(b.folder)}</div>` : ""}
                <div class="date">${new Date(b.dateAdded).toLocaleDateString("tr-TR")}</div>
            </div>
        `,
          )
          .join("")}

        <div class="domain-stats">
            <h3>Domain İstatistikleri</h3>
            ${Object.entries(domainAnalysis.domainCounts)
              .slice(0, 10)
              .map(
                ([domain, count]) => `
                <div class="domain-item">
                    <span>${e(domain)}</span>
                    <span>${count}</span>
                </div>
            `,
              )
              .join("")}
        </div>
    </div>
</body>
</html>`;
  }

  generateCSVExport(bookmarks, includeMetadata, includeDomains) {
    const headers = ["Başlık", "URL", "Domain", "Ekleme Tarihi"];
    if (includeMetadata) headers.push("ID", "Parent ID");
    if (includeDomains) headers.push("Domain Kategorisi");
    const withFolders = bookmarks.some((b) => b.folder);
    if (withFolders) headers.push("Klasör");

    const rows = bookmarks.map((b) => {
      const row = [
        b.title,
        b.url,
        this.extractDomain(b.url),
        new Date(b.dateAdded).toLocaleDateString("tr-TR"),
      ];
      if (includeMetadata) row.push(b.id, b.parentId || "");
      if (includeDomains) row.push(this.categorizeDomain(b.url));
      if (withFolders) row.push(b.folder);
      // RFC 4180: alan içindeki " karakteri "" olarak kaçırılır
      return row.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",");
    });

    // BOM: Excel Türkçe karakterleri doğru okusun
    return "﻿" + headers.join(",") + "\n" + rows.join("\n");
  }

  generateTXTExport(bookmarks) {
    return bookmarks
      .map(
        (b, index) =>
          `${index + 1}. ${b.title}\n   ${b.url}\n   ${this.extractDomain(b.url)}\n   ${new Date(b.dateAdded).toLocaleDateString("tr-TR")}\n${b.folder ? `   📁 ${b.folder}\n` : ""}`,
      )
      .join("\n");
  }

  generateXMLExport(bookmarks, folderName, exportDate) {
    const e = (v) => this.escapeHtml(v);
    return `<?xml version="1.0" encoding="UTF-8"?>
<bookmarks>
    <metadata>
        <folderName>${e(folderName)}</folderName>
        <exportDate>${exportDate}</exportDate>
        <totalCount>${bookmarks.length}</totalCount>
    </metadata>
    <items>
        ${bookmarks
          .map(
            (b) => `
        <bookmark>
            <title>${e(b.title)}</title>
            <url>${e(b.url)}</url>
            <domain>${e(this.extractDomain(b.url))}</domain>${b.folder ? `\n            <folder>${e(b.folder)}</folder>` : ""}
            <dateAdded>${new Date(b.dateAdded).toISOString()}</dateAdded>
        </bookmark>
        `,
          )
          .join("")}
    </items>
</bookmarks>`;
  }

  generateMarkdownExport(bookmarks, folderName, exportDate) {
    return `# ${folderName}

**Dışa aktarma tarihi:** ${new Date(exportDate).toLocaleDateString("tr-TR")}
**Toplam bookmark sayısı:** ${bookmarks.length}

## Bookmark Listesi

${bookmarks
  .map(
    (b, index) =>
      `${index + 1}. [${b.title}](${b.url}) - ${this.extractDomain(b.url)}${b.folder ? ` - 📁 ${b.folder}` : ""}`,
  )
  .join("\n")}

## Domain İstatistikleri

${Object.entries(this.generateDomainAnalysis(bookmarks).domainCounts)
  .slice(0, 10)
  .map(([domain, count]) => `- **${domain}**: ${count} bookmark`)
  .join("\n")}
`;
  }

  generateDomainAnalysis(bookmarks) {
    const domainCounts = {};
    bookmarks.forEach((bookmark) => {
      if (bookmark.url) {
        const domain = this.extractDomain(bookmark.url);
        domainCounts[domain] = (domainCounts[domain] || 0) + 1;
      }
    });

    const sortedDomains = Object.entries(domainCounts).sort(
      ([, a], [, b]) => b - a,
    );
    const [topDomain, topCount] = sortedDomains[0] || ["", 0];

    return {
      domainCounts: Object.fromEntries(sortedDomains), // çoktan aza sıralı
      uniqueDomains: sortedDomains.length,
      topDomain,
      topCount,
    };
  }

  categorizeDomain(url) {
    const domain = this.extractDomain(url);
    if (domain.includes("google")) return "Arama";
    if (domain.includes("youtube")) return "Video";
    if (domain.includes("github")) return "Geliştirme";
    if (domain.includes("stackoverflow")) return "Geliştirme";
    if (domain.includes("news") || domain.includes("haber")) return "Haber";
    return "Diğer";
  }

  // Import Fonksiyonları
  handleDragOver(e) {
    e.preventDefault();
    this.fileDropZone.classList.add("dragover");
  }

  handleDragLeave(e) {
    e.preventDefault();
    this.fileDropZone.classList.remove("dragover");
  }

  handleDrop(e) {
    e.preventDefault();
    this.fileDropZone.classList.remove("dragover");

    const files = e.dataTransfer.files;
    if (files.length > 0) {
      this.processImportFile(files[0]);
    }
  }

  handleFileSelect(e) {
    const file = e.target.files[0];
    if (file) {
      this.processImportFile(file);
    }
  }

  async processImportFile(file) {
    try {
      const text = await file.text();
      const format = this.detectFileFormat(file.name, text);

      this.importedData = await this.parseImportData(text, format);
      this.previewImportBtn.disabled = false;
      this.executeImportBtn.disabled = false;

      this.showStatus(`Dosya yüklendi: ${file.name} (${format})`, "success");
    } catch (error) {
      this.showStatus(`Dosya işlenemedi: ${error.message}`, "error");
    }
  }

  detectFileFormat(filename, content) {
    if (this.importFormat.value !== "auto") {
      return this.importFormat.value;
    }

    // Önce uzantı, sonra içeriğin başı (virgül her dosyada olabilir, en sona)
    const extension = filename.split(".").pop().toLowerCase();
    if (extension === "htm") return "html";
    if (["json", "html", "csv", "xml", "txt"].includes(extension)) {
      return extension;
    }
    const head = content.trimStart();
    if (head.startsWith("{") || head.startsWith("[")) return "json";
    if (head.startsWith("<?xml")) return "xml";
    if (head.startsWith("<")) return "html";
    return "csv";
  }

  async parseImportData(content, format) {
    switch (format) {
      case "json":
        return this.parseJSONImport(content);
      case "html":
      case "chrome":
      case "firefox":
        return this.parseHTMLImport(content);
      case "csv":
        return this.parseCSVImport(content);
      case "xml":
        return this.parseXMLImport(content);
      case "txt":
        // Herhangi bir metindeki URL'leri topla
        return {
          bookmarks: (content.match(/https?:\/\/[^\s"'<>]+/g) || []).map(
            (url) => ({ title: url, url }),
          ),
          metadata: { folderName: "TXT İçe Aktarılan" },
        };
      default:
        throw new Error("Desteklenmeyen format");
    }
  }

  parseJSONImport(content) {
    const data = JSON.parse(content);

    if (data.bookmarks) {
      return {
        bookmarks: data.bookmarks,
        metadata: {
          folderName: data.folderName || "İçe Aktarılan",
          exportDate: data.exportDate,
          totalCount: data.totalCount,
        },
      };
    }

    // Basit bookmark array'i veya chrome.bookmarks ağacı (children = klasör)
    return {
      bookmarks: Array.isArray(data) ? data : [data],
      metadata: { folderName: "İçe Aktarılan" },
    };
  }

  parseHTMLImport(content) {
    const doc = new DOMParser().parseFromString(content, "text/html");
    const rootList = doc.querySelector("dl");

    // Netscape formatı (tarayıcı dışa aktarımları): klasör yapısını koru,
    // değilse sayfadaki tüm linkleri düz liste olarak al
    const bookmarks = rootList
      ? this.parseNetscapeList(rootList)
      : [...doc.querySelectorAll("a[href]")].map((link) => ({
          title: link.textContent.trim() || link.getAttribute("href"),
          url: link.getAttribute("href"),
        }));

    return {
      bookmarks,
      metadata: { folderName: "HTML İçe Aktarılan" },
    };
  }

  // <DL> içindeki her <DT>: ya <A> (yer imi) ya da <H3> + <DL> (klasör)
  parseNetscapeList(list) {
    return [...list.querySelectorAll(":scope > dt, :scope > p > dt")].flatMap(
      (item) => {
        const link = item.querySelector(":scope > a");
        if (link) {
          return [
            {
              title: link.textContent.trim() || link.getAttribute("href"),
              url: link.getAttribute("href"),
            },
          ];
        }
        const heading = item.querySelector(":scope > h3");
        const children = item.querySelector(":scope > dl");
        return heading
          ? [
              {
                title: heading.textContent.trim(),
                children: children ? this.parseNetscapeList(children) : [],
              },
            ]
          : [];
      },
    );
  }

  // RFC 4180: tırnaklı alan virgül, "" ve satır sonu içerebilir
  parseCSV(text) {
    const rows = [[]];
    let field = "";
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c !== '"') field += c;
        else if (text[i + 1] === '"') field += text[++i];
        else quoted = false;
      } else if (c === '"') quoted = true;
      else if (c === ",") {
        rows.at(-1).push(field);
        field = "";
      } else if (c === "\n") {
        rows.at(-1).push(field);
        field = "";
        rows.push([]);
      } else if (c !== "\r") field += c;
    }
    rows.at(-1).push(field);
    return rows.filter((row) => row.some((v) => v.trim()));
  }

  parseCSVImport(content) {
    const [headers = [], ...rows] = this.parseCSV(content);
    const column = (...names) =>
      headers.findIndex((h) => names.some((n) => h.toLowerCase().includes(n)));
    const titleIndex = column("başlık", "title", "name");
    const urlIndex = column("url", "link", "href");
    if (urlIndex < 0) throw new Error("CSV'de URL sütunu bulunamadı");

    return {
      bookmarks: rows.map((row) => ({
        title: row[titleIndex] || row[urlIndex],
        url: row[urlIndex],
      })),
      metadata: { folderName: "CSV İçe Aktarılan" },
    };
  }

  parseXMLImport(content) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(content, "text/xml");
    const bookmarks = [];

    const bookmarkElements = doc.querySelectorAll("bookmark");
    bookmarkElements.forEach((bookmark) => {
      const title = bookmark.querySelector("title")?.textContent;
      const url = bookmark.querySelector("url")?.textContent;

      if (title && url) {
        bookmarks.push({ title, url });
      }
    });

    return {
      bookmarks,
      metadata: { folderName: "XML İçe Aktarılan" },
    };
  }

  // İçe aktarma güven sınırı: dosyadan gelen javascript:/data: linkleri alınmaz
  isImportableUrl(url) {
    return typeof url === "string" && /^https?:\/\//i.test(url);
  }

  flattenImported(nodes) {
    return nodes.flatMap((node) =>
      node.children ? this.flattenImported(node.children) : [node],
    );
  }

  previewImport() {
    if (!this.importedData) return;

    const leaves = this.flattenImported(this.importedData.bookmarks);
    const valid = leaves.filter((b) => this.isImportableUrl(b.url)).length;

    // İstatistikleri göster
    this.importStats.innerHTML = `
      <div class="preview-stat">
        <span class="label">Toplam</span>
        <span class="value">${leaves.length}</span>
      </div>
      <div class="preview-stat">
        <span class="label">Geçerli</span>
        <span class="value">${valid}</span>
      </div>
      <div class="preview-stat">
        <span class="label">Geçersiz</span>
        <span class="value">${leaves.length - valid}</span>
      </div>
    `;

    // İlk 10 bookmark'ı göster
    this.importList.innerHTML = leaves
      .slice(0, 10)
      .map((bookmark) => {
        const isValid = this.isImportableUrl(bookmark.url);
        return `
        <div class="preview-item">
          <span class="title">${this.escapeHtml(bookmark.title)}</span>
          <span class="status ${isValid ? "" : "error"}">${isValid ? "Geçerli" : "Geçersiz"}</span>
        </div>
      `;
      })
      .join("");

    this.importPreview.classList.remove("hidden");
  }

  async executeImport() {
    if (!this.importedData) return;

    const parentId =
      this.importDestination.value === "new-folder"
        ? (
            await chrome.bookmarks.create({
              title: `${this.importedData.metadata.folderName}_${new Date().toISOString().split("T")[0]}`,
            })
          ).id
        : this.requireFolder();

    const counts = { imported: 0, skipped: 0 };
    await this.importNodes(this.importedData.bookmarks, parentId, counts);
    // Aynı dosya yanlışlıkla ikinci kez aktarılmasın, istenirse yeniden seçilebilsin
    this.importedData = null;
    this.importFileInput.value = "";
    this.previewImportBtn.disabled = true;
    this.executeImportBtn.disabled = true;
    this.importPreview.classList.add("hidden");
    return `${counts.imported} bookmark içe aktarıldı, ${counts.skipped} atlandı`;
  }

  // Klasörleri koruyarak içe aktar; "Birleştir" modunda aynı adlı klasörler yeniden kullanılır
  async importNodes(nodes, parentId, counts) {
    const handling = this.importHandling.value;
    const existing = await this.getBookmarksFromFolder(parentId);
    const titles = new Set(existing.map((b) => b.title));
    const byUrl = new Map();
    const remember = (bookmark) => {
      titles.add(bookmark.title);
      if (!bookmark.url) return;
      const key = this.normalizeUrl(bookmark.url);
      if (!byUrl.has(key)) byUrl.set(key, bookmark);
    };
    existing.forEach(remember);

    for (const node of nodes) {
      try {
        if (node.children) {
          const title = node.title || "İçe Aktarılan";
          const folder =
            this.importDestination.value === "merge"
              ? await this.findOrCreateFolder(parentId, title)
              : await chrome.bookmarks.create({ parentId, title });
          await this.importNodes(node.children, folder.id, counts);
          continue;
        }

        if (!this.isImportableUrl(node.url)) {
          counts.skipped++;
          continue;
        }

        const title = node.title || node.url;
        const match = byUrl.get(this.normalizeUrl(node.url));

        if (match && handling === "skip") {
          counts.skipped++;
          continue;
        }
        if (match && handling === "overwrite") {
          await chrome.bookmarks.update(match.id, { title });
        } else {
          remember(
            await chrome.bookmarks.create({
              parentId,
              url: node.url,
              title:
                handling === "rename"
                  ? this.uniqueTitle(title, titles)
                  : title,
            }),
          );
        }
        counts.imported++;
      } catch {
        counts.skipped++;
      }
    }
  }

  uniqueTitle(title, titles) {
    let newTitle = title;
    for (let i = 1; titles.has(newTitle); i++) newTitle = `${title} (${i})`;
    return newTitle;
  }

  faviconUrl(pageUrl) {
    const url = new URL(chrome.runtime.getURL("/_favicon/"));
    url.searchParams.set("pageUrl", pageUrl);
    url.searchParams.set("size", "32");
    return url.toString();
  }

  renderBookmarks(bookmarks) {
    // Klasörler üstte, sonra yer imleri (her grup kendi sıralamasını korur)
    const items = [
      ...bookmarks.filter((b) => !b.url),
      ...bookmarks.filter((b) => b.url),
    ];
    this.itemsById = new Map(items.map((b) => [b.id, b]));

    if (!items.length) {
      this.bookmarksContainer.innerHTML =
        '<div class="empty-state">Gösterilecek yer imi yok</div>';
      return;
    }

    const e = (v) => this.escapeHtml(v);
    this.bookmarksContainer.innerHTML = items
      .map(
        (bookmark) => `
            <div class="bookmark-item${bookmark.url ? "" : " folder"}${this.checkResults.get(bookmark.id) === false ? " invalid" : ""}" data-id="${e(bookmark.id)}" tabindex="0">
                ${bookmark.url ? `<img class="favicon" src="${e(this.faviconUrl(bookmark.url))}" alt="" />` : '<span class="favicon">📁</span>'}
                <div class="bookmark-info">
                    <div class="bookmark-title">${e(bookmark.title || bookmark.url)}</div>
                    ${bookmark.url ? `<div class="bookmark-url">${e(bookmark.url)}</div>` : ""}
                    ${bookmark.url ? `<div class="bookmark-domain">${e(this.extractDomain(bookmark.url))}</div>` : ""}
                </div>
                <div class="item-actions">
                    <button data-action="edit" title="Düzenle / Taşı" aria-label="Düzenle">✏️</button>
                    ${bookmark.url ? '<button data-action="copy" title="URL Kopyala" aria-label="URL Kopyala">📋</button>' : ""}
                    <button data-action="delete" title="Sil" aria-label="Sil">🗑️</button>
                </div>
            </div>
        `,
      )
      .join("");
  }

  // Sayaçlar ekrandaki klasörü anlatır; link kontrolü sürerken klasör değişse de
  updateLinkStats() {
    const links = this.currentBookmarks.filter((b) => b.url);
    const checked = links.filter((b) => this.checkResults.has(b.id));
    this.updateStats({
      total: links.length,
      checked: checked.length,
      invalid: checked.filter((b) => !this.checkResults.get(b.id)).length,
    });
  }

  updateStats(stats) {
    if (stats.total !== undefined && this.stats.total) {
      this.stats.total.textContent = stats.total;
    }
    if (stats.invalid !== undefined && this.stats.invalid) {
      this.stats.invalid.textContent = stats.invalid;
    }
    if (stats.checked !== undefined && this.stats.checked) {
      this.stats.checked.textContent = stats.checked;
    }
  }

  initializeSaveLiveButton() {
    document.getElementById("save-live").addEventListener("click", () =>
      this.runSafely(async () => {
        const folderId = this.requireFolder();
        // İndirmeyi service worker yapar ama izin eklentinin tamamı için geçerlidir
        if (!(await this.ensureHostAccess())) return;

        // İş arka planda sürer; ilerleme ve sonuç saveProgress mesajlarıyla gelir
        const response = await chrome.runtime.sendMessage({
          action: "saveLive",
          folderId,
        });
        if (!response.success) throw new Error(response.message);
        return response.message;
      }),
    );
  }

  initializeButtons() {
    // Sekmeleri Kaydet: yeni klasöre kaydet ve o klasörü aç
    document.getElementById("save-tabs").addEventListener("click", () =>
      this.runSafely(async () => {
        const tabs = await chrome.tabs.query({ currentWindow: true });
        const timestamp = new Date().toISOString().split("T")[0];
        const folder = await chrome.bookmarks.create({
          title: `Tabs_${timestamp}`,
        });

        for (const tab of tabs) {
          if (tab.url) {
            await chrome.bookmarks.create({
              parentId: folder.id,
              title: tab.title,
              url: tab.url,
            });
          }
        }

        await this.loadBookmarkFolders();
        this.openFolder(folder.id);
        return "Tüm sekmeler kaydedildi!";
      }),
    );

    // Tekrarları Sil (seçili klasör)
    document.getElementById("delete-tabs").addEventListener("click", () =>
      this.runSafely(async () =>
        this.removeDuplicates(
          await this.getBookmarksFromFolder(this.requireFolder()),
        ),
      ),
    );

    document
      .getElementById("toggle-export-import")
      .addEventListener("click", () => {
        if (this.togglePanel(this.exportImportPanel)) {
          this.switchPanelTab("export");
        }
      });

    document
      .getElementById("bulk-operations")
      .addEventListener("click", () => this.togglePanel(this.bulkSection));

    document.getElementById("toggle-search").addEventListener("click", () => {
      if (this.togglePanel(this.searchSection)) this.searchInput.focus();
    });

    document.getElementById("toggle-stats").addEventListener("click", () => {
      if (this.togglePanel(this.statisticsSection)) this.updateStatistics();
    });

    // Tam sayfa: geniş alan + dosya seçerken popup'ın kapanma sorunu olmaz
    document.getElementById("open-tab").addEventListener("click", () =>
      chrome.tabs.create({ url: chrome.runtime.getURL("popup.html") }),
    );
  }

  // Sıralama fonksiyonları
  sortBookmarks(bookmarks, sortType) {
    const sortedBookmarks = [...bookmarks];

    switch (sortType) {
      case "alphabetical":
        return sortedBookmarks.sort((a, b) =>
          a.title.localeCompare(b.title, "tr"),
        );

      case "alphabetical-desc":
        return sortedBookmarks.sort((a, b) =>
          b.title.localeCompare(a.title, "tr"),
        );

      case "domain":
        return sortedBookmarks.sort((a, b) => {
          const domainA = this.extractDomain(a.url);
          const domainB = this.extractDomain(b.url);
          return domainA.localeCompare(domainB, "tr");
        });

      case "date":
        return sortedBookmarks.sort(
          (a, b) => new Date(b.dateAdded) - new Date(a.dateAdded),
        );

      case "date-desc":
        return sortedBookmarks.sort(
          (a, b) => new Date(a.dateAdded) - new Date(b.dateAdded),
        );

      default:
        return sortedBookmarks;
    }
  }

  extractDomain(url) {
    try {
      const urlObj = new URL(url);
      return urlObj.hostname.replace(/^www\./, "");
    } catch {
      return url || "";
    }
  }

  getFileExtension(format) {
    return { markdown: "md", netscape: "html" }[format] || format;
  }

  getMimeType(format) {
    const mimeTypes = {
      json: "application/json",
      html: "text/html",
      netscape: "text/html",
      csv: "text/csv",
      txt: "text/plain",
      xml: "application/xml",
      markdown: "text/markdown",
    };
    return mimeTypes[format] || "application/json";
  }
}

// Uygulamayı başlat (Node'da test için yalnızca sınıfı dışa aktar)
if (typeof module === "object") {
  module.exports = BookmarkManager;
} else {
  document.addEventListener("DOMContentLoaded", () => {
    window.bookmarkManager = new BookmarkManager();
  });
}
