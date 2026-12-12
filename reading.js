// Preferences and navigation shared by the five public pages.
const Reader = (() => {
  const one = selector => document.querySelector(selector);
  const all = selector => document.querySelectorAll(selector);
  const menu = one("#menu");
  function closeMenu() { menu.setAttribute("aria-expanded","false"); }
  menu.addEventListener("click",() => menu.setAttribute("aria-expanded", String(menu.getAttribute("aria-expanded") !== "true")));
  document.addEventListener("click", e => { if (!menu.contains(e.target)) closeMenu(); });
  document.addEventListener("focusin", e => { if (!e.target.closest(".site-header")) closeMenu(); });
  const nav = one("#navigation");
  menu.addEventListener("click", () => {
    if (menu.getAttribute("aria-expanded") === "true") nav.querySelector("a").focus();
  });
  function markPage() {
    if (document.body.dataset.page !== "home") return;
    nav.querySelector("[aria-current]")?.removeAttribute("aria-current");
    nav.children[location.hash === "#articles" ? 1 : 0].setAttribute("aria-current","page");
  }
  markPage();
  window.addEventListener("hashchange", markPage);

  const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + ({
    bookmark:"M5 3h14v18l-7-4.8L5 21Z", arrow:"M2 12h19m-7-7 7 7-7 7",
    close:"M5 5l14 14M5 19 19 5", next:"m9 5 7 7-7 7", prev:"m15 5-7 7 7 7"
  })[name] + '"/></svg>';
  const stateKey = "koe-reading-v1";
  let saved = [], recent = null, persistent = true;
  function read() {
    try {
      const state = JSON.parse(localStorage.getItem(stateKey)) || {};
      saved = Array.isArray(state.saved) ? state.saved : [];
      recent = state.recent;
    } catch { persistent = false; }
  }
  read();
  function write() {
    try { localStorage.setItem(stateKey,JSON.stringify({saved,recent})); }
    catch { persistent = false; }
  }
  const dialog = document.createElement("dialog");
  dialog.className = "desk";
  dialog.setAttribute("aria-labelledby","deskTitle");
  dialog.innerHTML = '<div class="desk-head"><h2 id="deskTitle"></h2><button aria-label="关闭">' + icon("close") + '</button></div>' +
    '<input type="search" aria-label="搜索长文" placeholder="输入标题、关键词或主题…" autocomplete="off">' +
    '<p class="desk-info" role="status"></p><div class="desk-items"></div>';
  document.body.append(dialog);
  const query = dialog.querySelector("input"), results = one(".desk-items");
  const info = one(".desk-info");
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.addEventListener("click", e => {
    if (e.target === dialog) {
      const rect = dialog.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) dialog.close();
    }
    if (e.target.closest("a")) dialog.close();
  });
  const normalize = value => String(value || "").normalize("NFKC").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const matches = (text, terms) => terms.every(term => term === "ai" ? text.split(" ").includes(term) : text.includes(term));
  let items, mode;
  function setItems(articles,editorial) {
    items = articles.map(a => ({
      id:a.id, date:a.date, title:a.zhTitle || a.title,
      key:normalize([a.title,a.zhTitle,editorial[a.id]?.summary,...(a.topics || []),...(a.alternateSources || []).map(s=>s.title)].join(" "))
    }));
    if (dialog.open) show();
  }
  function show() {
    if (!items) return;
    results.replaceChildren();
    const terms = normalize(query.value).split(" ").filter(Boolean);
    const shelf = mode === "shelf";
    const rows = shelf ? saved.map(id => items.find(a=>a.id===id)).filter(Boolean) : items.filter(a=>matches(a.key,terms));
    const last = shelf && items.find(a => a.id === recent?.id);
    info.textContent = shelf ? (persistent ? "书签和最近一次阅读位置保存在此浏览器。" : "浏览器无法保存，下次打开将丢失记录。") :
      (terms.length ? "找到 " + rows.length + " 篇长文" : "最近更新");
    function row(item, resume) {
      const line = document.createElement("div");
      const link = document.createElement("a");
      link.href = "article.html?id=" + encodeURIComponent(item.id) + (resume ? "&resume=1" + (recent.lang==="en" ? "&lang=en" : "") : "");
      const tag = document.createElement("small");
      tag.textContent = resume ? "继续阅读 · " + Math.round(recent.progress * 100) + "%" : item.date;
      link.append(tag,item.title);
      line.append(link);
      if (resume) line.className = "last-read";
      else if (shelf) line.insertAdjacentHTML("beforeend",saveButton(item.id,true));
      results.append(line);
    }
    if (last) row(last,true);
    if (!rows.length) {
      const note = document.createElement("p");
      note.textContent = shelf ? "还没有书签。在文章旁点书签图标，就能留到以后读。" : "没有匹配的长文，试试更短的关键词。";
      results.append(note);
    }
    rows.forEach(item=>row(item,false));
    results.scrollTop = 0;
  }
  function saveButton(id,compact = false) {
    const on = saved.includes(id);
    return '<button type="button" class="save" data-save="' + id + '" aria-label="收藏文章" aria-pressed="' + on + '" title="' +
      (on ? "移除书签" : "加入书签") + '">' + icon("bookmark") + (compact ? "" : "<span>" + (on ? "已收藏" : "收藏") + "</span>") + "</button>";
  }
  function refresh() {
    all("[data-save]").forEach(b => {
      const on = saved.includes(b.dataset.save);
      b.setAttribute("aria-pressed",String(on));
      b.title = on ? "移除书签" : "加入书签";
      if (b.querySelector("span")) b.querySelector("span").textContent = on ? "已收藏" : "收藏";
    });
    one('[data-open="shelf"]').classList.toggle("marked",saved.length > 0);
    if (dialog.open && mode === "shelf") show();
  }
  refresh();
  window.addEventListener("storage",e => { if (e.key===stateKey || !e.key) { read(); refresh(); } });
  window.addEventListener("pageshow", e => { if (e.persisted) { read(); refresh(); } });
  async function open(type) {
    mode = type;
    one("#deskTitle").textContent = mode === "search" ? "搜索文章" : "我的书签";
    query.hidden = mode !== "search";
    query.value = "";
    dialog.showModal();
    if (!query.hidden) query.focus();
    if (!items) {
      info.textContent = "正在读取文章…";
      try {
        const [catalog,index,editorial] = await Promise.all(["data/catalog.json","content/index.json","data/editorial.json"].map(async path=>(await fetch(path)).json()));
        const published = new Set(index.published);
        setItems(catalog.articles.filter(a=>published.has(a.id) && !published.has(a.duplicateOf)),editorial);
      } catch { info.textContent = "文章目录暂时无法读取，请稍后重试。"; }
    } else show();
  }
  query.addEventListener("input",show);
  query.addEventListener("keydown",e=>{if (e.key==="Enter" && !e.isComposing) results.querySelector("a")?.click();});
  document.addEventListener("click", e => {
    const button = e.target.closest("[data-save],[data-open]");
    if (!button) return;
    if (button.dataset.open) return open(button.dataset.open);
    const id = button.dataset.save;
    saved = saved.includes(id) ? saved.filter(key=>key!==id) : [id,...saved];
    write();
    refresh();
    if (dialog.open) dialog.querySelector("button").focus();
  });
  document.addEventListener("keydown", e => {
    if (e.key==="Escape" && menu.getAttribute("aria-expanded")==="true") { closeMenu(); menu.focus(); }
    if (e.key==="/" && !dialog.open && !e.ctrlKey && !e.altKey && !e.metaKey && !e.target.closest("input,select,textarea,[contenteditable]")) {
      e.preventDefault(); open("search");
    }
  });

  // Keep fragment links local even in /read/ pages with a base URL.
  if (document.body.dataset.articleId) {
    document.addEventListener("click", e => {
      const hash = e.target.closest("a")?.getAttribute("href");
      if (!hash?.startsWith("#") || e.defaultPrevented) return;
      const target = document.getElementById(hash.slice(1));
      if (!target) return;
      e.preventDefault();
      if (location.hash !== hash) location.hash = hash;
      else target.scrollIntoView();
      if (target.id==="readerMain") { target.tabIndex=-1; target.focus(); }
    });
  }
  function track(id,revision) {
    const bar = document.createElement("div");
    bar.className = "reading-progress";
    one(".site-header").append(bar);
    const panel = one(".reader-panels");
    if (new URLSearchParams(location.search).has("resume") && recent?.id === id && recent.revision === revision && !location.hash) {
      const y = panel.getBoundingClientRect().top + scrollY + recent.progress * panel.offsetHeight;
      window.scrollTo({top:y-one(".site-header").offsetHeight-65,behavior:"instant"});
    }
    let pending, dirty = false;
    function commit() {
      if (!dirty) return;
      dirty = false;
      write();
    }
    function update() {
      pending = false;
      const offset = one(".site-header").offsetHeight + 65;
      const ratio = (offset - panel.getBoundingClientRect().top)/Math.max(1,panel.offsetHeight);
      const progress = Math.min(1,Math.max(0,ratio));
      bar.style.transform = "scaleX(" + progress + ")";
      const links = all("#readerToc a");
      let active;
      for (const link of links) {
        if (document.getElementById(link.hash.slice(1))?.getBoundingClientRect().top > offset + 10) break;
        active = link;
      }
      const previous = one('#readerToc [aria-current]');
      if (active !== previous) {
        previous?.removeAttribute("aria-current");
        active?.setAttribute("aria-current","location");
      }
      if (ratio<0) return;
      recent = {id,revision,lang:one("#panel-en").hidden ? "zh" : "en",progress};
      dirty = true;
    }
    window.addEventListener("scroll",() => { if (!pending) pending = requestAnimationFrame(update); },{passive:true});
    window.addEventListener("scrollend",commit);
    window.addEventListener("pagehide",commit);
    document.addEventListener("visibilitychange",commit);
    one('[data-open="shelf"]').addEventListener("click",commit);
    update();
  }
  return {saveButton,icon,setItems,track,normalize,matches};
})();
