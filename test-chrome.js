// Çalıştır: node test-chrome.js — eklentiyi gerçek Chrome'da, geçici ve boş bir profille dener.
// Açık Chrome'unuza ve yer imlerinize dokunmaz. test.js'in göremediği yerler içindir:
// chrome.bookmarks, indirmeler, service worker ve arayüz.
const assert = require("assert");
const { spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const chromePath = require("./scripts/chrome.js");

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "bmp-test-"));
const downloads = path.join(temp, "indirilenler");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Site erişim iznini soran pencereye burada kimse basamaz: kopyada izin baştan verilir
function copyExtension() {
  const dir = path.join(temp, "eklenti");
  fs.mkdirSync(dir);
  for (const f of ["background.js", "popup.html", "popup.css", "popup.js", "demo.js", "icon.png"]) {
    fs.copyFileSync(path.join(__dirname, f), path.join(dir, f));
  }
  const { optional_host_permissions, ...manifest } = require("./manifest.json");
  manifest.host_permissions = optional_host_permissions;
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest));
  return dir;
}

const server = http.createServer((req, res) => {
  const reply = (status, type, body) => res.writeHead(status, { "Content-Type": type }).end(body);
  const route = req.url.split("?")[0];
  if (route === "/hang") return; // hiç yanıt vermez
  if (route === "/slow") return setTimeout(() => reply(200, "text/html", "ok"), 500);
  if (route === "/login") return reply(401, "text/html", "");
  if (route === "/busy") return reply(429, "text/html", "");
  if (route === "/gone") return reply(404, "text/html", "");
  if (route === "/pdf") return reply(200, "application/pdf", "%PDF-1.4");
  if (route === "/exe") return reply(200, "application/x-msdownload", "MZ");
  if (route === "/big") return reply(200, "text/html", "x".repeat(4e6));
  reply(200, "text/html", "<h1>ok</h1>");
});

// DevTools protokolü, boru üzerinden (--load-extension yeni Chrome'larda kaldırıldı)
function connect(child) {
  const waiting = new Map();
  let buffer = "";
  let lastId = 0;
  child.stdio[4].on("data", (chunk) => {
    const parts = (buffer + chunk).split("\0");
    buffer = parts.pop();
    for (const { id, result, error } of parts.map((p) => JSON.parse(p))) {
      const { resolve, reject } = waiting.get(id) || {};
      waiting.delete(id);
      if (error) reject?.(new Error(error.message));
      else resolve?.(result);
    }
  });
  return (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      waiting.set(++lastId, { resolve, reject });
      child.stdio[3].write(JSON.stringify({ id: lastId, method, params, sessionId }) + "\0");
    });
}

// Sayfanın içinde çalışan yardımcılar
function setup() {
  window.bm = bookmarkManager;
  window.wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.asked = "";
  window.confirm = (question) => ((asked = question), true);
  window.titles = async (id) => (await chrome.bookmarks.getChildren(id)).map((b) => b.title);
  window.openWith = async (title, items) => {
    const folder = await chrome.bookmarks.create({ parentId: "1", title });
    for (const [t, url] of items) await chrome.bookmarks.create({ parentId: folder.id, title: t, url });
    await wait(450); // liste yenilensin
    bm.openFolder(folder.id);
    await wait(100);
    return folder.id;
  };
  window.statusText = () => document.getElementById("status").firstChild?.textContent;
  window.undo = async () => {
    document.querySelector("#status button").click();
    await wait(300);
  };
}

const tests = {
  "ilk açılışta yer imi çubuğu seçili gelir": async (run) => {
    assert.strictEqual(await run(() => bm.folderSelect.value), "1");
  },

  "ilerleme çubuğu link kontrolünde görünür, sonra kaybolur": async (run) => {
    const r = await run(async (base) => {
      await openWith("Yavaş", [...Array(8)].map((_, i) => [`s${i}`, `${base}/slow?${i}`]));
      const bar = document.querySelector(".progress-container");
      const check = bm.checkLinks();
      const second = await bm.checkLinks();
      await wait(250);
      const during = bar.offsetHeight;
      await check;
      await wait(1200);
      return { during, after: bar.offsetHeight, second };
    });
    assert.ok(r.during > 0);
    assert.strictEqual(r.after, 0);
    assert.strictEqual(r.second, null, "aynı anda ikinci kontrol başlamamalı");
  },

  "giriş isteyen ve yoğun siteler ölü sayılmaz, işaret sıralama değişince kalır": async (run) => {
    const r = await run(async (base) => {
      await openWith("Durum", ["ok", "login", "busy", "gone"].map((p) => [p, `${base}/${p}`]));
      const dead = (await bm.checkLinks()).map((b) => b.title);
      bm.sortType.value = "date";
      bm.sortType.dispatchEvent(new Event("change"));
      await wait(100);
      const marked = [...document.querySelectorAll(".bookmark-item.invalid .bookmark-title")];
      return { dead, marked: marked.map((x) => x.textContent), count: bm.stats.invalid.textContent };
    });
    assert.deepStrictEqual(r, { dead: ["gone"], marked: ["gone"], count: "1" });
  },

  "tekrar silme # sonrasına dokunmaz, neyi sildiğini söyler, geri alınır": async (run) => {
    const r = await run(async () => {
      const id = await openWith("Tekrar", [
        ["Fatura", "https://mail.google.com/mail/u/0/#label/Fatura"],
        ["İş", "https://mail.google.com/mail/u/0/#label/Is"],
        ["Eski kopya", "https://ornek.com/a"],
        ["Yeni kopya", "https://ornek.com/a/"],
        ["Son", "https://ornek.com/b"],
      ]);
      await bm.runSafely(() => bm.runBulk("global-duplicates"));
      const after = await titles(id);
      await undo();
      return { after, asked, restored: await titles(id) };
    });
    assert.deepStrictEqual(r.after, ["Fatura", "İş", "Eski kopya", "Son"]);
    assert.ok(r.asked.includes("• Yeni kopya"));
    assert.deepStrictEqual(r.restored, ["Fatura", "İş", "Eski kopya", "Yeni kopya", "Son"]);
  },

  "silinen klasör içindekilerle ve eski yeriyle geri gelir": async (run) => {
    const r = await run(async () => {
      const id = await openWith("Silme", [["Önce", "https://a.com/"]]);
      const sub = await chrome.bookmarks.create({ parentId: id, title: "Alt" });
      await chrome.bookmarks.create({ parentId: sub.id, title: "İç", url: "https://b.com/" });
      await chrome.bookmarks.create({ parentId: id, title: "Sonra", url: "https://c.com/" });
      await bm.runSafely(() => bm.handleItemAction("delete", sub));
      const after = await titles(id);
      await undo();
      const [tree] = await chrome.bookmarks.getSubTree(id);
      return { after, restored: tree.children.map((c) => c.title), inner: tree.children[1].children?.[0].title };
    });
    assert.deepStrictEqual(r, { after: ["Önce", "Sonra"], restored: ["Önce", "Alt", "Sonra"], inner: "İç" });
  },

  "gruplama bookmarklet'lere dokunmaz": async (run) => {
    const r = await run(async () => {
      const id = await openWith("Grup", [
        ["J1", "javascript:void(1)"],
        ["J2", "javascript:void(2)"],
        ["G1", "https://site.com/1"],
        ["G2", "https://site.com/2"],
      ]);
      await bm.runBulk("group-domain");
      return titles(id);
    });
    assert.deepStrictEqual(r, ["J1", "J2", "site.com"]);
  },

  "başlıksız yer imi düzenlenebilir": async (run) => {
    const r = await run(async () => {
      const id = await openWith("Başlıksız", [["", "https://a.com/ikon"]]);
      const [node] = await chrome.bookmarks.getChildren(id);
      const edit = bm.handleItemAction("edit", node);
      await wait(50);
      bm.editorUrl.value = "https://a.com/yeni";
      document.querySelector('#editor button[value="ok"]').click();
      await wait(100);
      if (bm.editor.open) return "pencere kapanmadı";
      await edit;
      return (await chrome.bookmarks.get(node.id))[0].url;
    });
    assert.strictEqual(r, "https://a.com/yeni");
  },

  "arşiv eklentiden bugün açılana dokunmaz": async (run) => {
    const r = await run(async () => {
      const id = await openWith("Arşivlik", [["Bugün açılan", "https://a.com/1"], ["Unutulan", "https://a.com/2"]]);
      const [used] = await chrome.bookmarks.getChildren(id);
      bm.trackBookmarkUsage(used);
      // Eski tarihli yer imi API ile eklenemez; okunan tarihi eskit
      const read = chrome.bookmarks.getChildren;
      chrome.bookmarks.getChildren = async (folder) =>
        (await read(folder)).map((b) => ({ ...b, dateAdded: Date.now() - 500 * 864e5 }));
      await bm.runBulk("archive").finally(() => (chrome.bookmarks.getChildren = read));
      return titles(id);
    });
    assert.deepStrictEqual(r, ["Bugün açılan", "🗄️ Arşiv"]);
  },

  "JSON yedeği klasörleriyle geri yüklenir": async (run) => {
    const r = await run(async () => {
      const id = await openWith("Yedek", [["Kök", "https://a.com/kok"]]);
      const sub = await chrome.bookmarks.create({ parentId: id, title: "Alt" });
      await chrome.bookmarks.create({ parentId: sub.id, title: "İç", url: "https://a.com/ic" });
      bm.exportScope.value = "current";
      bm.exportFormat.value = "json";
      const { content, count } = await bm.buildExport();
      bm.includeFolders.checked = false;
      const plain = JSON.parse((await bm.buildExport()).content);
      bm.includeFolders.checked = true;

      const target = await openWith("Hedef", []);
      bm.importDestination.value = "current-folder";
      await bm.processImportFile(new File([content], "yedek.json"));
      const message = await bm.executeImport();
      const [tree] = await chrome.bookmarks.getSubTree(target);
      const shape = (n) => (n.children ? { [n.title]: n.children.map(shape) } : n.title);
      return { count, name: JSON.parse(content).folderName, plain: plain.bookmarks.map((b) => b.title), tree: shape(tree), message, again: bm.executeImportBtn.disabled };
    });
    assert.deepStrictEqual(r, {
      count: 2,
      name: "Yedek",
      plain: ["İç", "Kök"],
      tree: { Hedef: [{ Yedek: [{ Alt: ["İç"] }, "Kök"] }] },
      message: "2 bookmark içe aktarıldı, 0 atlandı",
      again: true,
    });
  },

  "içe aktarma önizlemesi geçersiz adresleri görünür işaretler": async (run) => {
    const r = await run(async () => {
      byId("toggle-export-import").click();
      document.querySelector('[data-tab="import"]').click();
      const items = [{ title: "İyi", url: "https://a.com" }, { title: "Kötü", url: "javascript:1" }];
      await bm.processImportFile(new File([JSON.stringify(items)], "a.json"));
      byId("preview-import").click();
      await wait(50);
      return [...document.querySelectorAll(".preview-item .badge")].map((b) => [b.textContent, b.checkVisibility({ opacityProperty: true })]);
    });
    assert.deepStrictEqual(r, [["Geçerli", true], ["Geçersiz", true]]);
  },

  // Gerçek popup en fazla 600 piksel yüksektir; test penceresi değil, içerik o boya indirilir
  "popup boyunda her paneldeki son düğmeye ve panel düğmelerine ulaşılır": async (run) => {
    const unreachable = await run(async () => {
      const container = document.querySelector(".container");
      const main = document.querySelector(".main-content");
      const isOnTop = (el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      };
      const missing = [];
      for (const height of [550, 600]) {
        container.style.height = `${height}px`;
        for (const [toggle, tab, last] of [
          ["toggle-export-import", "export", "execute-export"],
          ["toggle-export-import", "import", "execute-import"],
          ["bulk-operations", null, "archive-days"],
          ["toggle-search", null, "search-all"],
          ["toggle-stats", "overview", "oldest-bookmark"],
        ]) {
          bm.togglePanel(document.createElement("div")); // hepsini kapat
          byId(toggle).click();
          if (tab) document.querySelector(`[data-tab="${tab}"]`).click();
          await wait(30);
          // Kullanıcı gibi: yalnızca kaydırılabilen alan kaydırılır
          if (getComputedStyle(main).overflowY === "auto") {
            main.scrollTop = 0;
            const bar = byId("open-tab").parentElement.getBoundingClientRect().top;
            main.scrollTop = byId(last).getBoundingClientRect().bottom - bar + 4;
          }
          if (!isOnTop(byId(last))) missing.push(`${height}: ${last}`);
          if (!isOnTop(byId(toggle))) missing.push(`${height}: ${toggle}`);
        }
      }
      bm.togglePanel(document.createElement("div"));
      container.style.height = "";
      return missing;
    });
    assert.deepStrictEqual(unreachable, []);
  },

  "altbilgideki sürüm manifest'ten gelir": async (run) => {
    const shown = await run(() => document.querySelector(".footer-version").textContent);
    assert.strictEqual(shown, `v${require("./manifest.json").version}`);
  },

  "istatistik boş klasörde sıfırlanır": async (run) => {
    const r = await run(async () => {
      await openWith("Boş", []);
      byId("toggle-stats").click();
      await wait(50);
      byId("toggle-stats").click();
      return ["total-bookmarks", "avg-age", "oldest-bookmark"].map((id) => document.getElementById(id).textContent);
    });
    assert.deepStrictEqual(r, ["0", "0 gün", "-"]);
  },

  "düğme yazıları kesilmez": async (run) => {
    const cut = await run(() => {
      document.body.style.width = "420px";
      return [...document.querySelectorAll(".main-content > .action-buttons span:not(.icon)")]
        .filter((s) => s.scrollWidth > s.clientWidth && s.clientWidth)
        .map((s) => s.textContent);
    });
    assert.deepStrictEqual(cut, []);
  },
};

(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const profile = path.join(temp, "profil");
  fs.mkdirSync(path.join(profile, "Default"), { recursive: true });
  fs.mkdirSync(downloads);
  fs.writeFileSync(
    path.join(profile, "Default", "Preferences"),
    JSON.stringify({ download: { default_directory: downloads, prompt_for_download: false } }),
  );

  const child = spawn(
    chromePath,
    ["--headless=new", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--window-size=500,900", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", "about:blank"],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] },
  );
  const exited = new Promise((resolve) => child.on("exit", resolve));
  const send = connect(child);
  let failures = 0;

  // Süre sınırı: bozulan bir özellik testi asılı bırakmasın, başarısız etsin
  const report = async (name, fn, limit = 8000) => {
    try {
      await Promise.race([
        fn(),
        sleep(limit).then(() => {
          throw new Error(`${limit / 1000} saniyede bitmedi`);
        }),
      ]);
      console.log("✓", name);
    } catch (error) {
      failures++;
      console.log("✗", name, "\n ", error.message);
    }
  };

  try {
    const { id } = await send("Extensions.loadUnpacked", { path: copyExtension() });
    const openPopup = async () => {
      const { targetId } = await send("Target.createTarget", { url: `chrome-extension://${id}/popup.html` });
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
      const run = async (fn) => {
        const { result, exceptionDetails } = await send(
          "Runtime.evaluate",
          { expression: `(${fn})(${JSON.stringify(base)})`, awaitPromise: true, returnByValue: true, userGesture: true },
          sessionId,
        );
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
        return result.value;
      };
      await sleep(700);
      await run(setup);
      return { run, close: () => send("Target.closeTarget", { targetId }) };
    };

    // "Canlı" en uzun süren iş (yanıt vermeyen site 20 sn bekletir): başlat, popup'ı kapat,
    // diğer testler sürerken arka planda bitsin
    const first = await openPopup();
    await report("Canlı hemen yanıt verir, ikinci kez başlatılamaz", async () => {
      const r = await first.run(async (base) => {
        const folder = await openWith("Canlı", [
          ["Asılı 1", `${base}/hang?1`],
          ["Asılı 2", `${base}/hang?2`],
          ["Asılı 3", `${base}/hang?3`],
          ["Asılı 4", `${base}/hang?4`],
          ["Rapor", `${base}/pdf`],
          ["Program", `${base}/exe`],
          ["Kayıp", `${base}/gone`],
          ["Büyük", `${base}/big`],
          ["Aynı ad", `${base}/ok?1`],
          ["Aynı ad", `${base}/ok?2`],
        ]);
        document.getElementById("save-live").click();
        await wait(300);
        const message = statusText();
        const again = await chrome.runtime.sendMessage({ action: "saveLive", folderId: folder });
        return { message, again: again.success, badge: await chrome.action.getBadgeText({}) };
      });
      assert.deepStrictEqual(r, { message: "10 sayfa arka planda kaydediliyor, pencereyi kapatabilirsiniz.", again: false, badge: "10" });
    });
    await first.run(() => localStorage.clear());
    await first.close();

    const popup = await openPopup();
    await popup.run(() => {
      window.saveResult = null;
      chrome.runtime.onMessage.addListener((m) => {
        if (m.done) saveResult = m.message;
      });
    });
    for (const [name, test] of Object.entries(tests)) await report(name, () => test(popup.run));

    await report("Canlı popup kapanınca sürer, takılan siteyi atlar, türe göre kaydeder", async () => {
      let message;
      while (!(message = await popup.run(() => saveResult))) {
        await sleep(500);
      }
      // İndirme başlayınca sayılır; dosyaların diske yazılması biraz daha sürebilir
      while (fs.readdirSync(downloads).some((f) => f.endsWith(".crdownload"))) await sleep(200);
      assert.match(message, /^4 sayfa kaydedildi, 6 sayfa alınamadı: /);
      assert.strictEqual(await popup.run(() => chrome.action.getBadgeText({})), "");
      assert.deepStrictEqual(
        fs.readdirSync(downloads).map((f) => f.normalize("NFC")).sort(),
        ["Aynı_ad (1).html", "Aynı_ad.html", "Büyük.html", "Rapor.pdf"].sort(),
      );
      assert.strictEqual(fs.statSync(path.join(downloads, "Büyük.html")).size, 4e6);
    }, 40000);
  } catch (error) {
    failures++;
    console.error(error);
  } finally {
    await Promise.race([send("Browser.close").catch(() => {}), sleep(3000)]);
    await Promise.race([exited, sleep(3000)]);
    child.kill();
    server.closeAllConnections();
    server.close();
    try {
      fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch {
      console.warn("Geçici klasör silinemedi:", temp);
    }
  }
  console.log(failures ? `${failures} test başarısız` : "OK");
  process.exit(failures ? 1 : 0);
})();
