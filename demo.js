// Demo modu: popup.html eklenti dışında (GitHub Pages) açıldığında chrome.* API'sini
// bellekte taklit eder. Eklentinin içinde chrome.bookmarks zaten vardır, bu dosya hiçbir şey yapmaz.
// Değişiklikler sayfa yenilenince sıfırlanır.
if (!globalThis.chrome?.bookmarks) {
  const day = 24 * 60 * 60 * 1000;
  let nextId = 100;
  const nodes = new Map();

  const add = (parentId, title, url, ageDays = 30) => {
    const node = { id: String(nextId++), parentId, title, dateAdded: Date.now() - ageDays * day };
    if (url) node.url = url;
    else node.children = [];
    nodes.set(node.id, node);
    if (parentId) nodes.get(parentId).children.push(node);
    return node;
  };
  const folder = (parentId, title, items) => {
    const f = add(parentId, title);
    for (const [t, u, age] of items) add(f.id, t, u, age);
    return f;
  };

  // Örnek veri: tekrar, ölü link ve aynı domainden birden çok kayıt içerir
  nodes.set("0", { id: "0", title: "", children: [] });
  nextId = 1;
  const bar = add("0", "Yer işareti çubuğu");
  const other = add("0", "Diğer yer işaretleri");
  nextId = 100;
  folder(bar.id, "Geliştirme", [
    ["MDN Web Docs", "https://developer.mozilla.org/", 400],
    ["GitHub", "https://github.com/", 300],
    ["Chrome Extensions", "https://developer.chrome.com/docs/extensions", 120],
    ["MDN JavaScript", "https://developer.mozilla.org/docs/Web/JavaScript", 90],
    ["GitHub (tekrar)", "https://github.com/", 10],
    ["Stack Overflow", "https://stackoverflow.com/", 700],
  ]);
  folder(bar.id, "Okuma Listesi", [
    ["Wikipedia", "https://www.wikipedia.org/", 900],
    ["Hacker News", "https://news.ycombinator.com/", 45],
    ["Kaybolmuş bir blog", "https://bu-alan-adi-yok.invalid/yazi", 1200],
  ]);
  add(bar.id, "YouTube", "https://www.youtube.com/", 200);
  add(other.id, "Google Haritalar", "https://maps.google.com/", 500);

  const listeners = {};
  const event = (name) => ({ addListener: (fn) => (listeners[name] ||= []).push(fn) });
  const emit = (name) => (listeners[name] || []).forEach((fn) => fn());

  // Gerçek API gibi kopya döndür; getChildren alt klasör içeriği vermez
  const copy = (node, deep = true) => {
    const { children, ...rest } = node;
    const index = node.parentId ? nodes.get(node.parentId).children.indexOf(node) : 0;
    const out = { ...rest, index };
    if (children) out.children = deep ? children.map((c) => copy(c)) : [];
    return out;
  };
  const find = (id) => {
    const node = nodes.get(String(id));
    if (!node) throw new Error("Yer imi bulunamadı");
    return node;
  };
  const detach = (node) => {
    const siblings = nodes.get(node.parentId).children;
    siblings.splice(siblings.indexOf(node), 1);
  };
  const drop = (node) => {
    node.children?.forEach(drop);
    nodes.delete(node.id);
  };

  // Hem callback hem promise stilini destekle (popup.js ikisini de kullanıyor)
  const api = (fn) => (...args) => {
    const cb = typeof args.at(-1) === "function" ? args.pop() : null;
    const result = Promise.resolve().then(() => fn(...args));
    if (cb) result.then(cb);
    return result;
  };

  globalThis.chrome = {
    bookmarks: {
      getTree: api(() => [copy(nodes.get("0"))]),
      get: api((id) => [copy(find(id), false)]),
      getSubTree: api((id) => [copy(find(id))]),
      getChildren: api((id) => find(id).children.map((c) => copy(c, false))),
      search: api(({ url }) => [...nodes.values()].filter((n) => n.url === url).map((n) => copy(n))),
      create: api(({ parentId = bar.id, title = "", url, index }) => {
        const node = add(String(parentId), title, url, 0);
        if (index !== undefined) {
          detach(node);
          nodes.get(node.parentId).children.splice(index, 0, node);
        }
        emit("onCreated");
        return copy(node);
      }),
      update: api((id, changes) => {
        const node = find(id);
        if (changes.title !== undefined) node.title = changes.title;
        if (changes.url !== undefined && node.url) node.url = changes.url;
        emit("onChanged");
        return copy(node);
      }),
      move: api((id, { parentId, index }) => {
        const node = find(id);
        detach(node);
        node.parentId = String(parentId ?? node.parentId);
        const siblings = find(node.parentId).children;
        siblings.splice(index ?? siblings.length, 0, node);
        emit("onMoved");
        return copy(node);
      }),
      remove: api((id) => {
        const node = find(id);
        if (node.children?.length) throw new Error("Klasör boş değil");
        detach(node);
        drop(node);
        emit("onRemoved");
      }),
      removeTree: api((id) => {
        const node = find(id);
        detach(node);
        drop(node);
        emit("onRemoved");
      }),
      onCreated: event("onCreated"),
      onRemoved: event("onRemoved"),
      onChanged: event("onChanged"),
      onMoved: event("onMoved"),
      onChildrenReordered: event("onChildrenReordered"),
    },
    tabs: {
      query: api(() => [
        { title: "Bookmark Manager Pro", url: location.href, active: true },
        { title: "MDN Web Docs", url: "https://developer.mozilla.org/" },
      ]),
      create: api(({ url }) => void open(url, "_blank", "noopener")),
    },
    downloads: {
      download: api(({ url, filename }) => {
        const a = Object.assign(document.createElement("a"), { href: url, download: filename });
        a.click();
      }),
    },
    // Web sayfasında eklenti izni kavramı yok; link kontrolü izin sormadan çalışsın
    permissions: {
      request: api(() => true),
      contains: api(() => true),
    },
    runtime: {
      lastError: undefined,
      getURL: (path) => new URL(path.replace(/^\//, ""), location.href).href,
      onMessage: { addListener() {} },
      // "Canlı" kaydetme sayfaları arka planda indirir; tarayıcıda CORS buna izin vermez
      sendMessage: api(() => ({
        success: false,
        message: "Canlı kaydetme yalnızca eklentide çalışır.",
      })),
    },
  };

  // popup.js'ten önce çalışır (DOMContentLoaded dinleyicileri kayıt sırasıyla tetiklenir)
  document.addEventListener("DOMContentLoaded", () => {
    const proto = BookmarkManager.prototype;
    // Eklentinin _favicon servisi burada yok
    proto.faviconUrl = (url) =>
      `https://www.google.com/s2/favicons?sz=32&domain_url=${encodeURIComponent(url)}`;
    // Sayfadan başka sitelere CORS'suz istek atılamaz: opak yanıt = erişilebilir sayılır
    proto.checkUrl = async (url) => {
      if (!/^https?:/i.test(url)) return true;
      try {
        await fetch(url, { mode: "no-cors", signal: AbortSignal.timeout(10000) });
        return true;
      } catch {
        return false;
      }
    };
    document.title += " (Demo)";
  });
}
