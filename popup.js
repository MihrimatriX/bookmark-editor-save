// Sunucu yanıt verdi ama bizi içeri almadı: giriş isteyen, bot korumalı ya da o an yoğun
// site. Sayfa yerinde duruyor, ölü sayılmaz.
const GUARDED_STATUSES = new Set([401, 402, 403, 406, 407, 429, 451, 503, 999]);

// Dışa aktarma biçimleri. metadata/domains: "Dahil Et" kutularından hangisini kullanıyor
const EXPORT_FORMATS = {
  json: { extension: "json", mime: "application/json", metadata: true, domains: true },
  netscape: { extension: "html", mime: "text/html" },
  html: { extension: "html", mime: "text/html" },
  csv: { extension: "csv", mime: "text/csv", metadata: true },
  txt: { extension: "txt", mime: "text/plain" },
  xml: { extension: "xml", mime: "application/xml" },
  markdown: { extension: "md", mime: "text/markdown" },
};

// Tek karşılaştırıcı: her karşılaştırmada localeCompare(…, "tr") çağırmaktan hızlı
const collator = new Intl.Collator("tr");

const byId = (id) => document.getElementById(id);
const today = () => new Date().toISOString().split("T")[0];
const formatDate = (date) => new Date(date).toLocaleDateString("tr-TR");

class BookmarkManager {
  constructor() {
    this.initializeElements();
    this.bindEvents();
    this.initializeTheme();
    this.showVersion();
    this.refresh();
  }

  initializeElements() {
    this.folderSelect = byId("folder-select");
    this.sortType = byId("sort-type");
    this.bookmarkList = document.querySelector(".bookmark-list");
    this.progressContainer = document.querySelector(".progress-container");
    this.status = byId("status");

    // Ekle / düzenle penceresi
    this.editor = byId("editor");
    this.editorName = byId("editor-name");
    this.editorUrl = byId("editor-url");
    this.editorParent = byId("editor-parent");

    // Açılıp kapanan paneller
    this.exportImportPanel = byId("export-import-panel");
    this.searchSection = byId("search-section");
    this.statisticsSection = byId("statistics-section");
    this.bulkSection = byId("bulk-section");

    this.searchInput = byId("search-input");
    this.searchType = byId("search-type");
    this.regexSearch = byId("regex-search");
    this.caseSensitive = byId("case-sensitive");
    this.searchAll = byId("search-all");
    this.searchResultsInfo = byId("search-results-info");

    this.exportScope = byId("export-scope");
    this.exportFormat = byId("export-format");
    this.exportSort = byId("export-sort");
    this.includeMetadata = byId("include-metadata");
    this.includeFolders = byId("include-folders");
    this.includeDomains = byId("include-domains");

    this.importFormat = byId("import-format");
    this.importDestination = byId("import-destination");
    this.importHandling = byId("import-handling");
    this.fileDropZone = byId("file-drop-zone");
    this.importFileInput = byId("import-file-input");
    this.importPreview = byId("import-preview");
    this.previewImportBtn = byId("preview-import");
    this.executeImportBtn = byId("execute-import");

    this.stats = {
      total: byId("totalLinks"),
      invalid: byId("invalidLinks"),
      checked: byId("checkedLinks"),
    };

    this.currentBookmarks = []; // seçili klasörün içi
    this.filteredBookmarks = []; // ekranda görünenler
    this.itemsById = new Map();
    this.usageData = this.loadUsageData();
    this.checkResults = new Map(); // yer imi id → link açılıyor mu
  }

  bindEvents() {
    // Dönen metin başarı, hata ise hata mesajı olarak gösterilir (runSafely)
    const actions = {
      "check-links": () => this.checkLinks(),
      "folder-up": () => this.goUp(),
      "add-page": () => this.addCurrentPage(),
      "new-folder": () => this.createFolder(),
      "open-all": () => this.openAll(),
      "search-btn": () => this.performSearch(),
      "clear-search": () => this.clearSearch(),
      "preview-export": () => this.previewExport(),
      "execute-export": () => this.executeExport(),
      "preview-import": () => this.previewImport(),
      "execute-import": () => this.executeImport(),
      "save-tabs": () => this.saveTabs(),
      "save-live": () => this.saveLive(),
      "delete-tabs": async () =>
        this.removeDuplicates(await chrome.bookmarks.getChildren(this.requireFolder())),
      "toggle-export-import": () => this.togglePanel(this.exportImportPanel),
      "bulk-operations": () => this.togglePanel(this.bulkSection),
      "toggle-search": () => {
        if (this.togglePanel(this.searchSection)) this.searchInput.focus();
      },
      "toggle-stats": () => {
        if (this.togglePanel(this.statisticsSection)) this.updateStatistics();
      },
      // Tam sayfa: geniş alan + dosya seçerken popup'ın kapanma sorunu olmaz
      "open-tab": () => void chrome.tabs.create({ url: chrome.runtime.getURL("popup.html") }),
    };
    for (const [id, action] of Object.entries(actions)) {
      byId(id).addEventListener("click", () => this.runSafely(action));
    }
    this.bulkSection.querySelectorAll("[data-bulk]").forEach((button) =>
      button.addEventListener("click", () =>
        this.runSafely(() => this.runBulk(button.dataset.bulk)),
      ),
    );
    document
      .querySelectorAll(".tab")
      .forEach((tab) => tab.addEventListener("click", () => this.switchTab(tab)));

    this.folderSelect.addEventListener("change", () => {
      localStorage.setItem("lastFolder", this.folderSelect.value);
      this.loadBookmarks();
    });
    this.sortType.addEventListener("change", () => this.loadBookmarks());

    // Liste: tek dinleyiciyle aç / düzenle / kopyala / sil
    this.bookmarkList.addEventListener("click", (e) => {
      const item = e.target.closest(".bookmark-item");
      if (!item) return;
      const action = e.target.closest("[data-action]")?.dataset.action || "open";
      this.runSafely(() => this.handleItemAction(action, this.itemsById.get(item.dataset.id)));
    });
    this.bookmarkList.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || !e.target.classList.contains("bookmark-item")) return;
      this.runSafely(() => this.handleItemAction("open", this.itemsById.get(e.target.dataset.id)));
    });

    // Yazdıkça arar
    this.searchInput.addEventListener("input", () => {
      clearTimeout(this.searchTimeout);
      this.searchTimeout = setTimeout(() => this.performSearch(), 300);
    });
    [this.searchType, this.regexSearch, this.caseSensitive, this.searchAll].forEach((el) =>
      el.addEventListener("change", () => this.performSearch()),
    );

    this.exportFormat.addEventListener("change", () => this.updateExportOptions());
    this.updateExportOptions();

    this.fileDropZone.addEventListener("click", () => this.importFileInput.click());
    for (const type of ["dragover", "dragleave", "drop"]) {
      this.fileDropZone.addEventListener(type, (e) => {
        e.preventDefault();
        this.fileDropZone.classList.toggle("dragover", type === "dragover");
        if (type === "drop") this.processImportFile(e.dataTransfer.files[0]);
      });
    }
    this.importFileInput.addEventListener("change", () =>
      this.processImportFile(this.importFileInput.files[0]),
    );

    // Yer imleri başka yerden değişirse (Chrome yöneticisi, senkronizasyon) tazele
    for (const event of ["onCreated", "onRemoved", "onChanged", "onMoved", "onChildrenReordered"]) {
      chrome.bookmarks[event].addListener(() => {
        clearTimeout(this.refreshTimeout);
        this.refreshTimeout = setTimeout(() => this.refresh(), 300);
      });
    }

    // Arka plandaki "Canlı" kaydetmenin ilerlemesi
    chrome.runtime.onMessage.addListener((message) => {
      if (message.type !== "saveProgress") return;
      this.updateProgress(message.current, message.total, "Sayfalar kaydediliyor...");
      if (message.done) {
        this.hideProgress();
        this.showStatus(message.message, message.failed ? "warning" : "success");
      }
    });
  }

  // Sürüm tek yerde, manifest.json'da yazar
  async showVersion() {
    const { version } = await chrome.runtime.getManifest();
    document.querySelector(".footer-version").textContent = `v${version}`;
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
    const folderId = this.requireFolder();
    if (this.checking) {
      this.showStatus("Link kontrolü zaten sürüyor", "warning");
      return null;
    }

    this.checking = true;
    try {
      if (!(await this.ensureHostAccess())) return null;
      // Bağlantı yokken her link ölü görünür
      if (!navigator.onLine) throw new Error("İnternet bağlantısı yok");

      const bookmarks = (await chrome.bookmarks.getChildren(folderId)).filter(
        (b) => b.url,
      );
      const invalid = [];
      let checkedCount = 0;

      // Önceki kontrolün sonuçlarını sıfırla
      bookmarks.forEach((b) => this.checkResults.delete(b.id));
      this.bookmarkList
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
            this.bookmarkList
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
    this.status.textContent = message;
    this.status.className = `toast show ${type}`;
    if (undo) {
      const button = document.createElement("button");
      button.textContent = "Geri Al";
      button.addEventListener("click", () => this.runSafely(undo), { once: true });
      this.status.append(button);
    }

    clearTimeout(this.statusTimeout);
    this.statusTimeout = setTimeout(
      () => this.status.classList.remove("show"),
      undo ? 10000 : 3000,
    );
  }

  updateProgress(current, total, text) {
    clearTimeout(this.progressTimeout);
    this.progressContainer.classList.remove("hidden");
    document.querySelector(".progress-fill").style.width = `${total ? (current / total) * 100 : 0}%`;
    document.querySelector(".progress-text").textContent = text;
    document.querySelector(".progress-count").textContent = `${current}/${total}`;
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
      const bookmarkTreeNodes = await chrome.bookmarks.getTree();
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

  initializeTheme() {
    const toggle = byId("theme-toggle");
    const apply = (theme) => {
      document.documentElement.dataset.theme = theme;
      toggle.textContent = theme === "light" ? "🌓" : "☀️";
    };
    apply(localStorage.getItem("theme") || "light");

    toggle.addEventListener("click", () => {
      const theme = document.documentElement.dataset.theme === "light" ? "dark" : "light";
      localStorage.setItem("theme", theme);
      apply(theme);
    });
  }

  async loadBookmarks() {
    const folderId = this.folderSelect.value;
    try {
      this.currentBookmarks = folderId
        ? await chrome.bookmarks.getChildren(folderId)
        : [];
      this.updateLinkStats();
      if (!this.statisticsSection.classList.contains("hidden")) this.updateStatistics();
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
    byId("editor-heading").textContent = heading;
    this.editorName.value = title;
    this.editorName.required = !isBookmark; // çubukta yalnız simgesi duran yer imleri başlıksızdır
    this.editorUrl.value = url || "";
    this.editorUrl.required = isBookmark;
    byId("editor-url-field").classList.toggle("hidden", !isBookmark);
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
      ? this.flattenBookmarkTree((await chrome.bookmarks.getTree())[0])
      : this.currentBookmarks;

    const results = source.filter(
      this.searchMatcher(query, {
        field: this.searchType.value,
        regex: this.regexSearch.checked,
        exact: this.caseSensitive.checked,
      }),
    );

    this.filteredBookmarks = this.sortBookmarks(results, this.sortType.value);
    this.renderBookmarks(this.filteredBookmarks);
    this.searchResultsInfo.textContent = `${results.length} sonuç bulundu`;
    this.searchResultsInfo.classList.remove("hidden");
  }

  // Aramayı bir kez hazırlar; dönen işlev her yer iminde yalnızca dener
  searchMatcher(query, { field = "all", regex = false, exact = false } = {}) {
    const fields = {
      title: (b) => [b.title],
      url: (b) => [b.url],
      domain: (b) => [this.extractDomain(b.url)],
      all: (b) => [b.title, b.url, this.extractDomain(b.url)],
    }[field];

    let test;
    if (regex) {
      try {
        const pattern = new RegExp(query, exact ? "" : "i");
        test = (text) => pattern.test(text);
      } catch {
        // yarım yazılmış regex: düz metin olarak ara
      }
    }
    if (!test) {
      const normalize = exact ? (text) => text : this.foldText;
      const needle = normalize(query);
      test = (text) => normalize(text).includes(needle);
    }
    return (bookmark) => fields(bookmark).some((text) => text && test(text));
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
    const dates = bookmarks.map((b) => b.dateAdded);
    const count = bookmarks.length;
    const averageAge = count
      ? (Date.now() - dates.reduce((sum, d) => sum + d, 0) / count) / (24 * 60 * 60 * 1000)
      : 0;

    byId("total-bookmarks").textContent = count;
    byId("unique-domains").textContent = new Set(
      bookmarks.map((b) => this.extractDomain(b.url)),
    ).size;
    byId("avg-age").textContent = `${Math.round(averageAge)} gün`;
    byId("oldest-bookmark").textContent = count
      ? formatDate(dates.reduce((a, b) => Math.min(a, b)))
      : "-";
  }

  // [ad, sayı] çiftlerini istatistik satırlarına çevirir
  renderStatsList(id, rows) {
    byId(id).innerHTML = rows
      .map(
        ([name, count]) => `
      <div class="stats-row">
        <span class="name">${this.escapeHtml(name)}</span>
        <span class="count">${count}</span>
      </div>`,
      )
      .join("");
  }

  updateDomainStats(bookmarks) {
    const { domainCounts } = this.generateDomainAnalysis(bookmarks);
    this.renderStatsList("domain-stats", Object.entries(domainCounts).slice(0, 20));
  }

  updateDateStats(bookmarks) {
    const months = {};
    for (const { dateAdded } of bookmarks) {
      const date = new Date(dateAdded);
      const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      months[month] = (months[month] || 0) + 1;
    }
    this.renderStatsList("date-stats", Object.entries(months).sort().reverse().slice(0, 15));
  }

  // Bu eklentiden açılan yer imlerinin gerçek tıklama sayıları
  updateUsageStats() {
    const rows = Object.values(this.usageData)
      .sort((a, b) => b.count - a.count)
      .slice(0, 10)
      .map(({ title, count }) => [title || "?", count]);
    this.renderStatsList(
      "usage-stats",
      rows.length ? rows : [["Henüz bu eklentiden açılan yer imi yok", ""]],
    );
  }

  // Sekmeler: data-tab="x" düğmesi aynı paneldeki #x-panel'i açar
  switchTab(tab) {
    const panel = tab.closest(".panel");
    panel
      .querySelectorAll(".tab")
      .forEach((other) => other.classList.toggle("active", other === tab));
    panel
      .querySelectorAll(".tab-panel")
      .forEach((content) =>
        content.classList.toggle("active", content.id === `${tab.dataset.tab}-panel`),
      );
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
          this.flattenBookmarkTree((await chrome.bookmarks.getTree())[0]),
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
    const [root] = await chrome.bookmarks.getTree();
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
    for (const bookmark of await chrome.bookmarks.getChildren(folderId)) {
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
    const children = await chrome.bookmarks.getChildren(folderId);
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
    const days = Number(byId("archive-days").value) || 365;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const old = (await chrome.bookmarks.getChildren(folderId)).filter(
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
    const children = await chrome.bookmarks.getChildren(parentId);
    return (
      children.find((c) => !c.url && c.title === title) ||
      chrome.bookmarks.create({ parentId, title })
    );
  }

  // Seçili biçimin kullanmadığı kutular gizlenir
  updateExportOptions() {
    const { metadata, domains } = EXPORT_FORMATS[this.exportFormat.value];
    this.includeMetadata.parentElement.classList.toggle("hidden", !metadata);
    this.includeDomains.parentElement.classList.toggle("hidden", !domains);
  }

  async previewExport() {
    const { content } = await this.buildExport();
    byId("preview-content").textContent =
      content.length > 500 ? content.slice(0, 500) + "..." : content;
    byId("export-preview").classList.remove("hidden");
  }

  async executeExport() {
    const format = this.exportFormat.value;
    const { extension, mime } = EXPORT_FORMATS[format];
    const { content, count } = await this.buildExport();
    const url = URL.createObjectURL(new Blob([content], { type: mime }));

    await chrome.downloads.download({
      url,
      filename: `bookmarks_${this.exportScope.value}_${this.exportSort.value}_${today()}.${extension}`,
      saveAs: false,
    });
    return `${count} bookmark ${format.toUpperCase()} formatında dışa aktarıldı!`;
  }

  async buildExport() {
    const sort = this.exportSort.value;
    const withFolders = this.includeFolders.checked;
    const tree = await this.getExportTree();
    const bookmarks = this.sortBookmarks(
      withFolders
        ? this.flattenWithFolders(tree)
        : this.flattenBookmarkTree({ children: tree }),
      sort,
    );
    const name = this.getExportName();
    const metadata = this.includeMetadata.checked;

    const generate = {
      netscape: () => this.generateNetscapeExport(withFolders ? tree : bookmarks),
      json: () =>
        this.generateJSONExport(bookmarks, name, {
          tree: withFolders ? this.sortTree(tree, sort) : bookmarks,
          metadata,
          domains: this.includeDomains.checked,
        }),
      html: () => this.generateHTMLExport(bookmarks, name),
      csv: () => this.generateCSVExport(bookmarks, { metadata }),
      txt: () => this.generateTXTExport(bookmarks),
      xml: () => this.generateXMLExport(bookmarks, name),
      markdown: () => this.generateMarkdownExport(bookmarks, name),
    }[this.exportFormat.value];
    return { content: generate(), count: bookmarks.length };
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
        return (await chrome.bookmarks.getTree())[0].children;
      case "filtered":
        return this.filteredBookmarks.filter((b) => b.url);
      default:
        return chrome.bookmarks.getSubTree(this.requireFolder());
    }
  }

  getExportName() {
    if (this.exportScope.value === "all") return "Tüm Bookmarklar";
    if (this.exportScope.value === "filtered") return "Filtrelenmiş Sonuçlar";
    // Listedeki "── " girintisi dosyaya geçmesin
    return this.folderSelect.selectedOptions[0].text.replace(/^[─\s]+/, "");
  }

  flattenBookmarkTree(node) {
    return (node.children || []).flatMap((child) =>
      child.url ? [child] : this.flattenBookmarkTree(child),
    );
  }

  escapeHtml(value) {
    return String(value ?? "").replace(
      /[&<>"']/g,
      (c) => `&#${c.charCodeAt(0)};`,
    );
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

  generateJSONExport(bookmarks, name, { tree = bookmarks, metadata, domains } = {}) {
    // Klasör { title, children } olur; içe aktarma bu yapıyı geri kurar
    const toItems = (nodes) =>
      nodes.map((b) =>
        b.children
          ? { title: b.title, children: toItems(b.children) }
          : {
              title: b.title,
              url: b.url,
              dateAdded: new Date(b.dateAdded).toISOString(),
              ...(metadata && { id: b.id, parentId: b.parentId }),
              ...(domains && { domain: this.extractDomain(b.url) }),
            },
      );

    return JSON.stringify(
      {
        folderName: name,
        exportDate: new Date().toISOString(),
        totalCount: bookmarks.length,
        bookmarks: toItems(tree),
        ...(domains && { domainAnalysis: this.generateDomainAnalysis(bookmarks) }),
      },
      null,
      2,
    );
  }

  generateHTMLExport(bookmarks, name) {
    const domainAnalysis = this.generateDomainAnalysis(bookmarks);
    const e = (v) => this.escapeHtml(v);

    return `<!DOCTYPE html>
<html lang="tr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${e(name)} - Yer İmleri</title>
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
            <h1>${e(name)}</h1>
            <p>Dışa aktarma tarihi: ${formatDate(Date.now())}</p>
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
                <div class="date">${formatDate(b.dateAdded)}</div>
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

  generateCSVExport(bookmarks, { metadata } = {}) {
    const withFolders = bookmarks.some((b) => b.folder);
    const rows = [
      [
        "Başlık",
        "URL",
        "Domain",
        "Ekleme Tarihi",
        ...(metadata ? ["ID", "Parent ID"] : []),
        ...(withFolders ? ["Klasör"] : []),
      ],
      ...bookmarks.map((b) => [
        b.title,
        b.url,
        this.extractDomain(b.url),
        formatDate(b.dateAdded),
        ...(metadata ? [b.id, b.parentId] : []),
        ...(withFolders ? [b.folder] : []),
      ]),
    ];
    // RFC 4180: alan içindeki " karakteri "" olarak kaçırılır
    const quote = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    // BOM: Excel Türkçe karakterleri doğru okusun
    return "\uFEFF" + rows.map((row) => row.map(quote).join(",")).join("\n");
  }

  generateTXTExport(bookmarks) {
    return bookmarks
      .map(
        (b, index) =>
          `${index + 1}. ${b.title}\n   ${b.url}\n   ${this.extractDomain(b.url)}\n   ${formatDate(b.dateAdded)}\n${b.folder ? `   📁 ${b.folder}\n` : ""}`,
      )
      .join("\n");
  }

  generateXMLExport(bookmarks, name) {
    const e = (v) => this.escapeHtml(v);
    return `<?xml version="1.0" encoding="UTF-8"?>
<bookmarks>
    <metadata>
        <folderName>${e(name)}</folderName>
        <exportDate>${new Date().toISOString()}</exportDate>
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

  generateMarkdownExport(bookmarks, name) {
    return `# ${name}

**Dışa aktarma tarihi:** ${formatDate(Date.now())}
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

  async processImportFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const format = this.detectFileFormat(file.name, text);

      this.importedData = this.parseImportData(text, format);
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

  // Dönen: { bookmarks, folderName }; bookmarks iç içe klasör ({ title, children }) içerebilir
  parseImportData(content, format) {
    switch (format) {
      case "json":
        return this.parseJSONImport(content);
      case "html":
        return { bookmarks: this.parseHTMLImport(content), folderName: "HTML İçe Aktarılan" };
      case "csv":
        return { bookmarks: this.parseCSVImport(content), folderName: "CSV İçe Aktarılan" };
      case "xml":
        return { bookmarks: this.parseXMLImport(content), folderName: "XML İçe Aktarılan" };
      case "txt":
        // Herhangi bir metindeki URL'leri topla
        return {
          bookmarks: (content.match(/https?:\/\/[^\s"'<>]+/g) || []).map((url) => ({
            title: url,
            url,
          })),
          folderName: "TXT İçe Aktarılan",
        };
    }
  }

  // Kendi yedeğimiz, düz bir liste ya da chrome.bookmarks ağacı (children = klasör)
  parseJSONImport(content) {
    const data = JSON.parse(content);
    return {
      bookmarks: data.bookmarks || (Array.isArray(data) ? data : [data]),
      folderName: data.folderName || "İçe Aktarılan",
    };
  }

  parseHTMLImport(content) {
    const doc = new DOMParser().parseFromString(content, "text/html");
    const rootList = doc.querySelector("dl");

    // Netscape formatı (tarayıcı dışa aktarımları): klasör yapısını koru,
    // değilse sayfadaki tüm linkleri düz liste olarak al
    return rootList
      ? this.parseNetscapeList(rootList)
      : [...doc.querySelectorAll("a[href]")].map((link) => ({
          title: link.textContent.trim() || link.getAttribute("href"),
          url: link.getAttribute("href"),
        }));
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

    return rows.map((row) => ({
      title: row[titleIndex] || row[urlIndex],
      url: row[urlIndex],
    }));
  }

  parseXMLImport(content) {
    const doc = new DOMParser().parseFromString(content, "text/xml");
    return [...doc.querySelectorAll("bookmark")].map((bookmark) => ({
      title: bookmark.querySelector("title")?.textContent,
      url: bookmark.querySelector("url")?.textContent,
    }));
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
    const leaves = this.flattenImported(this.importedData.bookmarks);
    const valid = leaves.filter((b) => this.isImportableUrl(b.url)).length;

    byId("import-stats").innerHTML = Object.entries({
      Toplam: leaves.length,
      Geçerli: valid,
      Geçersiz: leaves.length - valid,
    })
      .map(
        ([label, value]) =>
          `<div class="preview-stat"><span>${label}</span><span class="value">${value}</span></div>`,
      )
      .join("");

    byId("import-list").innerHTML = leaves
      .slice(0, 10)
      .map((bookmark) => {
        const isValid = this.isImportableUrl(bookmark.url);
        return `
        <div class="preview-item">
          <span class="title">${this.escapeHtml(bookmark.title || bookmark.url)}</span>
          <span class="badge ${isValid ? "" : "error"}">${isValid ? "Geçerli" : "Geçersiz"}</span>
        </div>`;
      })
      .join("");

    this.importPreview.classList.remove("hidden");
  }

  async executeImport() {
    const parentId =
      this.importDestination.value === "new-folder"
        ? (
            await chrome.bookmarks.create({
              title: `${this.importedData.folderName}_${today()}`,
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
    const existing = await chrome.bookmarks.getChildren(parentId);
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
    return chrome.runtime.getURL(`/_favicon/?size=32&pageUrl=${encodeURIComponent(pageUrl)}`);
  }

  renderBookmarks(bookmarks) {
    // Klasörler üstte, sonra yer imleri (her grup kendi sıralamasını korur)
    const items = [
      ...bookmarks.filter((b) => !b.url),
      ...bookmarks.filter((b) => b.url),
    ];
    this.itemsById = new Map(items.map((b) => [b.id, b]));

    if (!items.length) {
      this.bookmarkList.innerHTML =
        '<div class="empty-state">Gösterilecek yer imi yok</div>';
      return;
    }

    const e = (v) => this.escapeHtml(v);
    this.bookmarkList.innerHTML = items
      .map(
        (bookmark) => `
            <div class="bookmark-item${bookmark.url ? "" : " folder"}${this.checkResults.get(bookmark.id) === false ? " invalid" : ""}" data-id="${e(bookmark.id)}" tabindex="0">
                ${bookmark.url ? `<img class="favicon" loading="lazy" src="${e(this.faviconUrl(bookmark.url))}" alt="" />` : '<span class="favicon">📁</span>'}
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
    this.stats.total.textContent = links.length;
    this.stats.checked.textContent = checked.length;
    this.stats.invalid.textContent = checked.filter((b) => !this.checkResults.get(b.id)).length;
  }

  async saveLive() {
    const folderId = this.requireFolder();
    // İndirmeyi service worker yapar ama izin eklentinin tamamı için geçerlidir
    if (!(await this.ensureHostAccess())) return;

    // İş arka planda sürer; ilerleme ve sonuç saveProgress mesajlarıyla gelir
    const response = await chrome.runtime.sendMessage({ action: "saveLive", folderId });
    if (!response.success) throw new Error(response.message);
    return response.message;
  }

  // Penceredeki sekmeleri tarihli yeni bir klasöre kaydeder ve o klasörü açar
  async saveTabs() {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    const folder = await chrome.bookmarks.create({ title: `Tabs_${today()}` });
    for (const { title, url } of tabs) {
      if (url) await chrome.bookmarks.create({ parentId: folder.id, title, url });
    }
    await this.loadBookmarkFolders();
    this.openFolder(folder.id);
    return "Tüm sekmeler kaydedildi!";
  }

  sortBookmarks(bookmarks, sortType) {
    const compare = {
      alphabetical: (a, b) => collator.compare(a.title, b.title),
      "alphabetical-desc": (a, b) => collator.compare(b.title, a.title),
      date: (a, b) => b.dateAdded - a.dateAdded,
      "date-desc": (a, b) => a.dateAdded - b.dateAdded,
    }[sortType];
    if (compare) return [...bookmarks].sort(compare);
    if (sortType !== "domain") return [...bookmarks];
    // Adres ayrıştırmak pahalı: her karşılaştırmada değil, yer imi başına bir kez
    return bookmarks
      .map((bookmark) => ({ bookmark, domain: this.extractDomain(bookmark.url) }))
      .sort((a, b) => collator.compare(a.domain, b.domain))
      .map(({ bookmark }) => bookmark);
  }

  extractDomain(url) {
    try {
      const urlObj = new URL(url);
      return urlObj.hostname.replace(/^www\./, "");
    } catch {
      return url || "";
    }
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
