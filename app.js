const $ = (selector, root = document) => root.querySelector(selector);

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

async function loadJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(path + ": HTTP " + response.status);
  return response.json();
}

async function loadText(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(path + ": HTTP " + response.status);
  return response.text();
}

function articleUrl(article) {
  return "article.html?id=" + encodeURIComponent(article.id);
}

function coverUrl(article) {
  return "covers/" + encodeURIComponent(article.id) + ".jpg";
}

function setupCarousel(track, count, position, previous, next, toggle) {
  const section = track.parentElement;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (count > 1) {
    const firstCardCopy = track.firstElementChild.cloneNode(true);
    firstCardCopy.setAttribute("aria-hidden", "true");
    firstCardCopy.inert = true;
    track.appendChild(firstCardCopy);
  }
  let timer;
  let wrapTimer;
  let manuallyPaused = false;
  let hovering = false;
  let focused = false;
  const rawIndex = () => Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
  const currentIndex = () => rawIndex() % count;
  const update = () => {
    position.textContent = String(currentIndex() + 1).padStart(2, "0") + " / " + String(count).padStart(2, "0");
  };
  const resetAtEnd = () => {
    if (rawIndex() === count) track.scrollTo({ left: 0, behavior: "instant" });
  };
  const stop = () => { clearInterval(timer); timer = undefined; };
  const canPlay = () => count > 1 && !manuallyPaused && !hovering && !focused && !document.hidden && !reducedMotion.matches;
  const start = () => {
    stop();
    if (canPlay()) timer = window.setInterval(() => go(1, false), 5000);
  };
  const go = (step, restart = true) => {
    const target = step > 0 && currentIndex() === count - 1 ? count : (currentIndex() + step + count) % count;
    track.scrollTo({ left: target * track.clientWidth, behavior: reducedMotion.matches ? "instant" : "smooth" });
    if (target === count) {
      clearTimeout(wrapTimer);
      wrapTimer = window.setTimeout(resetAtEnd, 900);
    }
    if (restart) start();
  };
  previous.addEventListener("click", () => go(-1));
  next.addEventListener("click", () => go(1));
  toggle.addEventListener("click", () => {
    manuallyPaused = !manuallyPaused;
    toggle.textContent = manuallyPaused ? "▶" : "Ⅱ";
    toggle.setAttribute("aria-label", manuallyPaused ? "继续自动轮播" : "暂停自动轮播");
    toggle.title = toggle.getAttribute("aria-label");
    start();
  });
  section.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") { hovering = true; stop(); }
  });
  section.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse") { hovering = false; start(); }
  });
  section.addEventListener("focusin", () => { focused = true; stop(); });
  section.addEventListener("focusout", () => {
    window.setTimeout(() => { focused = section.contains(document.activeElement); start(); }, 0);
  });
  track.addEventListener("pointerdown", stop);
  track.addEventListener("pointerup", start);
  track.addEventListener("scroll", update, { passive: true });
  track.addEventListener("scrollend", resetAtEnd);
  window.addEventListener("resize", update);
  document.addEventListener("visibilitychange", start);
  reducedMotion.addEventListener("change", start);
  update();
  start();
}

function visiblePublishedArticles(catalog, published) {
  return catalog.articles.filter((article) => published.has(article.id)
    && (!article.duplicateOf || !published.has(article.duplicateOf)));
}

const normalizeSearch = Reader.normalize;

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  return String(minutes).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}

function sourceRow(label, url, text) {
  return '<div class="source-row"><dt>' + escapeHtml(label) + '</dt><dd><a href="' +
    escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(text) +
    '</a></dd></div>';
}

function restoreArticleImages(articleId) {
  const english = $("#panel-en");
  const chinese = $("#panel-zh");
  // Two older approved English copies still contain self-promotional blocks.
  // Keep the immutable releases intact; omit those blocks when reading.
  if (articleId === "c8584a33de17") {
    let node = [...english.children].find((item) => item.textContent.startsWith("Before we begin, self-sponsorship"));
    while (node && node.tagName !== "H3") {
      const next = node.nextElementSibling;
      node.remove();
      node = next;
    }
  }
  if (articleId === "2fd39bf36809") {
    for (const node of [...english.children]) {
      if (node.textContent.startsWith("I’ve actually created all of these for you") ||
          node.textContent.startsWith("» You can find all of them here")) node.remove();
      if (node.tagName === "IMG") node.remove();
    }
  }
  const originalImages = [...english.querySelectorAll("img")];
  const candidates = originalImages.map((img, index) => ({ img, index })).filter(({ img }) => {
    try { return new URL(img.src).hostname === "substackcdn.com"; } catch { return false; }
  });
  if (!candidates.length || chinese.querySelector("img")) return;

  // Older Chinese releases may have different paragraph counts. Match numbered
  // sections first, then use the reading depth inside that section.
  const englishNodes = [...english.children];
  const chineseNodes = [...chinese.children];
  const textSize = (node) => node.textContent.trim().length;
  const sectionHeadings = (nodes) => {
    const headings = nodes.map((node, index) => ({ node, index }))
      .filter(({ node }) => /^H[23]$/.test(node.tagName));
    const level = Math.min(...headings.map(({ node }) => Number(node.tagName[1])));
    return headings.filter(({ node }) => Number(node.tagName[1]) === level);
  };
  const enHeadings = sectionHeadings(englishNodes);
  const zhHeadings = sectionHeadings(chineseNodes);
  const chineseNumerals = { "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10 };
  const sectionNumber = (heading) => {
    const value = heading?.textContent.trim() || "";
    const step = value.match(/^(?:Step\s*(\d+)|第([一二三四五六七八九十\d]+)步)/i);
    if (step) return Number(step[1] || chineseNumerals[step[2]] || step[2]);
    const arabic = value.match(/^(\d+)[.、．\s]/);
    if (arabic) return Number(arabic[1]);
    const han = value.match(/^([一二三四五六七八九十])[、.．]/);
    if (han) return chineseNumerals[han[1]];
    const roman = value.match(/^(VII|VIII|VI|IV|III|II|IX|V|I|X)(?:\s|[.、．—–-])/i);
    if (!roman) return null;
    return { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 }[roman[1].toUpperCase()];
  };
  const lastFigureAfter = new Map();
  for (const { img, index } of candidates) {
    const imageNodeIndex = englishNodes.findIndex((node) => node.contains(img));
    const enSectionIndex = enHeadings.findLastIndex(({ index: headingIndex }) => headingIndex <= imageNodeIndex);
    const enSection = enHeadings[enSectionIndex];
    const number = sectionNumber(enSection?.node);
    const zhSectionIndex = number == null ? enSectionIndex : zhHeadings.findIndex(({ node }) => sectionNumber(node) === number);
    const zhSection = zhHeadings[zhSectionIndex >= 0 ? zhSectionIndex : enSectionIndex];
    const enStart = enSection ? enSection.index + 1 : 0;
    const enEnd = enHeadings[enSectionIndex + 1]?.index ?? englishNodes.length;
    const zhStart = zhSection ? zhSection.index + 1 : 0;
    const zhEnd = zhHeadings[(zhSectionIndex >= 0 ? zhSectionIndex : enSectionIndex) + 1]?.index ?? chineseNodes.length;
    const enLength = englishNodes.slice(enStart, enEnd).reduce((sum, node) => sum + textSize(node), 0) || 1;
    const enRead = englishNodes.slice(enStart, Math.max(enStart, imageNodeIndex)).reduce((sum, node) => sum + textSize(node), 0);
    const zhLength = chineseNodes.slice(zhStart, zhEnd).reduce((sum, node) => sum + textSize(node), 0);
    const target = (enRead / enLength) * zhLength;
    let read = 0;
    let anchor = chineseNodes[Math.max(0, zhStart - 1)];
    for (const node of chineseNodes.slice(zhStart, zhEnd)) {
      read += textSize(node);
      if (target > 0) anchor = node;
      if (read >= target) break;
    }
    if (!anchor) continue;
    const figure = document.createElement("figure");
    figure.className = "source-figure";
    const copy = document.createElement("img");
    copy.src = img.src;
    copy.alt = img.alt || "Dan Koe 原文插图";
    copy.loading = "lazy";
    copy.decoding = "async";
    figure.appendChild(copy);
    const caption = document.createElement("figcaption");
    caption.textContent = "原文插图";
    figure.appendChild(caption);
    const insertionPoint = lastFigureAfter.get(anchor) || anchor;
    insertionPoint.after(figure);
    lastFigureAfter.set(anchor, figure);
  }
}

// A path stays hidden until all three independent releases are available.
function readingPaths(byId) {
  return [
    ["清晨的第一小时，留给什么？","把两份写于不同年份的晨间安排放在一起读。先看散步怎样帮他写作，再看当他手里多了一个产品，如何决定早上先做哪件事。",["11ab61963246","ce05923bd82b","219c50925a3f"]],
    ["读过的书，怎么变成自己的观点？","试着在读完后合上书，写下一个你想讲给朋友听的例子。再回到第三篇，看看怎样把例子讲成一段完整的故事。",["bb21cd81cbaf","989c3298e35c","39687aa5b458"]],
    ["哪些事可以交给 AI？","挑一个你反复在做的任务，分出自己要判断的部分和可以交给工具的部分。带着这份分工，去读 Dan Koe 的三次尝试。",["ba46e862477a","c5082ae56a10","f99a8cf8f443"]]
  ].filter(([, ,ids])=>ids.every(id=>byId.has(id)));
}

// Optional line breaks and shorter teasers for the current issue. New picks
// automatically inherit the reviewed title, summary and article cover.
const coverNotes = {
  "0a5ab0a4fac5": ["如何用一天", "重新审视整个生活", "如果未来五年一切照旧，一个普通的周二会是什么样？从这道题开始，写下你想改变的生活。"],
  "39687aa5b458": ["如何更清楚、", "更有条理地表达自己", "脑子里有很多想法，开口却讲不清楚。试着从一个小故事开始，把零散的知识串成自己的观点。"],
  "bae61bd5e559": ["战略思考的艺术：", "怎样朝真正重要的目标前进", "又学会一个新工具，你离目标更近了吗？试着先写下这件事会怎样失败，再决定下一步。"],
  "f99724fdd30a": ["2026 年，如何开始", "一个人的事业", "先写内容、积累读者，还是先做一款产品？顺着从零到第一笔收入的过程，看清每一步的先后。"],
  "0d100632b454": ["2027 年最赚钱的 AI 生意：", "一个人的创意团队", "一个人如何为企业提供内容服务？从展示自己的作品到拿下第一位客户，看看 AI 可以帮上哪些忙。"]
};

function frontPage(articles, editorial, featured) {
  const byId = new Map(articles.map(a => [a.id,a]));
  const covers = Object.keys(featured).map(id => byId.get(id)).filter(Boolean);
  const section = $("#featured");
  const track = $("#featuredTrack");
  const num = n => String(n).padStart(2,"0");
  if (covers.length) {
    section.hidden=false;
    const toggle = $("#featuredToggle");
    $(".folio-actions").hidden = covers.length < 2;
    $("#featuredPrev").innerHTML=Reader.icon("prev");
    $("#featuredNext").innerHTML=Reader.icon("next");
    track.innerHTML = covers.map((article,i)=>{
      const title=article.zhTitle || article.title;
      const url=articleUrl(article);
      const note=coverNotes[article.id];
      const custom=note && note[0]+note[1]===title;
      const summary=custom ? note[2] : editorial[article.id]?.summary || "";
      const heading=custom ? escapeHtml(note[0])+"<br>"+escapeHtml(note[1]) : escapeHtml(title);
      return '<article class="folio-copy" aria-label="'+(i+1)+' / '+covers.length+'">' +
        '<div class="rubric"><b>重点推荐</b><span>' + escapeHtml(article.topics?.[0] || "长文") + '</span><time>' + article.date.replaceAll("-",".") + '</time></div>' +
        '<h2 class="'+(title.length>17 ? "long-title" : "")+'"><a href="'+url+'">'+heading+'</a></h2>' +
        '<p>'+escapeHtml(summary)+'</p>' +
        '<div class="folio-links"><a class="begin" href="'+url+'">开始阅读'+Reader.icon("arrow")+'</a>'+Reader.saveButton(article.id)+'</div>'+
        '<a class="folio-art" href="'+url+'" tabindex="-1" aria-hidden="true"><img src="'+coverUrl(article)+'" width="1200" height="675" fetchpriority="'+(i===0?'high':'low')+'" alt=""></a></article>';
    }).join("");
    let current=0, paused=false, hover=false, timer;
    const reduce=matchMedia("(prefers-reduced-motion: reduce)");
    function loop() {
      clearTimeout(timer);
      if (covers.length>1 && !reduce.matches && !paused && !hover && !section.contains(document.activeElement)
          && !document.hidden && !$("dialog[open]") && section.getBoundingClientRect().bottom>0)
        timer=setTimeout(()=>flip(1),5000);
    }
    function flip(step) {
      current=(current+step+covers.length)%covers.length;
      section.dataset.slide=current;
      [...track.children].forEach((el,i)=>{el.inert=i!==current; el.classList.toggle("active",i===current);});
      $("#featuredPosition").innerHTML='<strong>'+num(current+1)+'</strong><span style="--step:'+current+';--total:'+covers.length+'"></span>'+num(covers.length);
      loop();
    }
    $("#featuredPrev").onclick=()=>flip(-1);
    $("#featuredNext").onclick=()=>flip(1);
    toggle.onclick=()=>{
      paused=!paused;
      toggle.textContent=paused?"▶":"Ⅱ";
      toggle.title=paused?"继续自动轮播":"暂停自动轮播";
      toggle.setAttribute("aria-label",toggle.title);
      loop();
    };
    track.onpointerenter=e=>{ if(e.pointerType==="mouse"){hover=true;loop();} };
    track.onpointerleave=()=>{hover=false;loop();};
    section.onfocusin=loop;
    section.onfocusout=()=>setTimeout(loop,0);
    let touch;
    section.addEventListener("touchstart",e=>{ clearTimeout(timer); touch=e.touches[0]; },{passive:true});
    section.addEventListener("touchend",e=>{
      const dx=e.changedTouches[0].clientX-touch.clientX;
      const dy=e.changedTouches[0].clientY-touch.clientY;
      if(Math.abs(dx)>55 && Math.abs(dx)>Math.abs(dy)*1.5) flip(dx<0?1:-1);
      else loop();
    });
    reduce.addEventListener("change",loop);
    document.addEventListener("visibilitychange",loop);
    $("dialog").addEventListener("close",loop);
    new IntersectionObserver(loop).observe(section);
    flip(0);
  }
  const paths=readingPaths(byId);
  if (paths.length) {
    $("#paths").hidden=false;
    const buttons=$("#pathButtons");
    buttons.innerHTML=paths.map(([name],i)=>'<button type="button" aria-controls="pathDetail"><i>'+num(i+1)+'</i>'+name+Reader.icon("arrow")+'</button>').join("");
    function choose(index){
      [...buttons.children].forEach((b,i)=>b.setAttribute("aria-pressed",String(i===index)));
      const [,note,ids]=paths[index];
      $("#pathDetail").innerHTML='<p>'+note+'</p>'+ids.map(id=>{
        const a=byId.get(id);
        return '<a href="'+articleUrl(a)+'&amp;path='+ids[0]+'"><time>'+a.date.slice(0,4)+'</time>'+escapeHtml(a.zhTitle || a.title)+'<span>↗</span></a>';
      }).join("");
    }
    [...buttons.children].forEach((b,i)=>b.onclick=()=>choose(i));
    choose(Math.max(0,paths.findIndex(([, ,ids])=>ids[0]===new URLSearchParams(location.search).get("path"))));
  }
  document.documentElement.classList.remove("waiting");
}


function initHome(catalog, contentIndex, editorial, featured) {
  const published = new Set(contentIndex.published || []);
  const articles = visiblePublishedArticles(catalog, published);
  const count = $("#articleCount");
  const list = $("#articleList");
  const input = $("#searchInput");
  const tagBar = $("#topicFilters");
  const yearSelect = $("#yearFilter");
  const format = $("#formatFilter");
  const hasAudio = a => Boolean(contentIndex.media?.[a.id]?.audioUrl || contentIndex.media?.[a.id]?.spotifyEpisodeId);
  const hasVideo = a => Boolean(contentIndex.media?.[a.id]?.videoId);
  const sortSelect = $("#sortOrder");
  const searchIndex = new Map(articles.map((article) => [article.id, normalizeSearch([
    article.title, article.zhTitle || "", editorial[article.id]?.summary || "",
    ...(article.topics || []), ...(article.alternateSources || []).map((source) => source.title),
  ].join(" "))]));
  let selectedTopic = "";
  let featuredOnly = false;

  frontPage(articles, editorial, featured);
  const topics = [...new Set(articles.flatMap((article) => article.topics || []))];
  const years = [...new Set(articles.map((article) => (article.date || "").slice(0, 4)).filter(Boolean))].sort().reverse();
  tagBar.innerHTML = ['<button type="button" data-topic="" aria-pressed="true">全部</button>',
    ...(articles.some((article) => featured[article.id]) ? ['<button type="button" data-featured="true" aria-pressed="false">重点推荐</button>'] : []),
    ...topics.map((topic) => '<button type="button" data-topic="' + escapeHtml(topic) + '" aria-pressed="false">' + escapeHtml(topic) + '</button>')].join("");
  yearSelect.innerHTML = '<option value="">全部年份</option>' + years.map((year) => '<option value="' + escapeHtml(year) + '">' + escapeHtml(year) + ' 年</option>').join("");

  function render() {
    const u=new URL(location.href);
    Object.entries({q:input.value,format:format.value,year:yearSelect.value,sort:sortSelect.value==="oldest"?"oldest":"",pick:featuredOnly?"1":"",topic:selectedTopic})
      .forEach(([key,value])=>value?u.searchParams.set(key,value):u.searchParams.delete(key));
    if(u.href!==location.href) history.replaceState(null,"",u);
    const terms = normalizeSearch(input.value).split(/\s+/).filter(Boolean);
    const matches = articles.filter((article) => {
      const searchable = searchIndex.get(article.id);
      return Reader.matches(searchable,terms)
        && (!format.value || (format.value==="video" ? hasVideo(article) : hasAudio(article)))
        && (!featuredOnly || Boolean(featured[article.id]))
        && (!selectedTopic || (article.topics || []).includes(selectedTopic))
        && (!yearSelect.value || (article.date || "").startsWith(yearSelect.value));
    }).sort((a, b) => sortSelect.value === "oldest" ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date));
    count.textContent = matches.length === articles.length ? articles.length + " 篇可读" : matches.length + " / " + articles.length + " 篇";
    list.innerHTML = matches.length ? matches.map((article) =>
      '<article class="article-card">' +
      '<a class="card-cover" href="' + articleUrl(article) + (hasVideo(article) || hasAudio(article) ? '#listen' : '') +
      '" aria-label="' + escapeHtml(hasVideo(article) ? '查看视频：' : hasAudio(article) ? '收听音频：' : '阅读：') + escapeHtml(article.zhTitle || article.title) + '">' +
      '<img src="' + coverUrl(article) + '" alt="" loading="lazy" width="1200" height="675">' +
      (hasVideo(article) || hasAudio(article) ? '<span class="play" aria-hidden="true">▶</span>' : '')+'</a>' +
      '<div class="card-copy"><div class="card-meta"><time datetime="' + escapeHtml(article.date || "") + '">' + escapeHtml(article.date || "") + '</time>' +
      (featured[article.id] ? '<span class="featured-label">重点推荐</span>' : '') + '</div>' +
      '<h3><a href="' + articleUrl(article) + '">' + escapeHtml(article.zhTitle || article.title) + '</a></h3>' +
      '<p class="card-summary">' + escapeHtml(editorial[article.id]?.summary || "") + '</p>' +
      '<div class="card-bottom"><div class="card-topics">' + (article.topics || []).map((topic) => '<span>' + escapeHtml(topic) + '</span>').join("") +
      '</div>' + Reader.saveButton(article.id,true) + '</div></div></article>'
    ).join("") : '<p class="empty-state">没有找到匹配的文章。</p>';
  }
  input.addEventListener("input", render);
  yearSelect.addEventListener("change", render);
  format.addEventListener("change", render);
  sortSelect.addEventListener("change", render);
  tagBar.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-topic], button[data-featured]");
    if (!button) return;
    featuredOnly = button.dataset.featured === "true";
    selectedTopic = featuredOnly ? "" : button.dataset.topic;
    tagBar.querySelectorAll("button").forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
    render();
  });
  function showFilteredArticles(button) {
    if (!button) return;
    input.value = format.value = yearSelect.value = "";
    button.click();
    input.focus({ preventScroll: true });
    location.hash = "articles";
    $("#articles").scrollIntoView({ block: "start" });
  }
  $("#featuredFilter").addEventListener("click", () => {
    showFilteredArticles(tagBar.querySelector('button[data-featured="true"]'));
  });
  const state = new URLSearchParams(location.search);
  input.value=state.get("q") || "";
  if (["video","audio"].includes(state.get("format"))) format.value=state.get("format");
  if ([...yearSelect.options].some(y=>y.value===state.get("year"))) yearSelect.value=state.get("year");
  if (state.get("sort")==="oldest") sortSelect.value="oldest";
  const initial=[...tagBar.children].find(b=>state.get("pick") ? b.dataset.featured : b.dataset.topic===state.get("topic"));
  if (initial) initial.click(); else render();
  if (["#articles","#paths"].includes(location.hash)) $(location.hash).scrollIntoView({behavior:"instant"});
}

function renderMedia(article) {
  const target = $("#readerMedia");
  let audio = null;
  let spotifyFrame = null;
  let audioToggle = null;
  let videoButton = null;
  const videoSrc = (seconds = 0) => {
    // 用 www.youtube.com 而不是 youtube-nocookie.com，并且带上 origin：
    // 浏览器已登录 YouTube 时，nocookie 域内拿不到会话 Cookie，YouTube 无法确认身份，
    // 点播放就返回「Sign in to confirm you're not a bot」。换成 www.youtube.com + origin 才认得出人。
    // iframe 只在点击封面后创建，属于真实用户手势，autoplay 是合法的。
    const url = new URL("https://www.youtube.com/embed/" + encodeURIComponent(article.videoId));
    url.searchParams.set("rel", "0");
    url.searchParams.set("playsinline", "1");
    url.searchParams.set("autoplay", "1");
    if (location.origin && location.origin !== "null") url.searchParams.set("origin", location.origin);
    if (seconds) url.searchParams.set("start", String(seconds));
    return url.toString();
  };
  function playVideo(seconds = 0) {
    const frame = document.createElement("iframe");
    frame.className = "video-frame";
    frame.src = videoSrc(seconds);
    frame.title = article.title + " · 视频";
    frame.allow = "autoplay; encrypted-media; picture-in-picture";
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.allowFullscreen = true;
    target.querySelector(".video-cover, .video-frame")?.replaceWith(frame);
    if (!target.querySelector(".video-fallback")) {
      const fallback = document.createElement("a");
      fallback.className = "video-fallback";
      fallback.href = "https://www.youtube.com/watch?v=" + encodeURIComponent(article.videoId);
      fallback.target = "_blank";
      fallback.rel = "noopener noreferrer";
      fallback.textContent = "播放器打不开？到 YouTube 上看";
      frame.after(fallback);
    }
    audio?.pause();
  }
  function showNativeAudio() {
    if (!spotifyFrame || !audio) return;
    spotifyFrame.replaceWith(audio);
    spotifyFrame = null;
    audioToggle.textContent = "换用 Spotify 播放";
  }
  if (article.videoId) {
    const label = document.createElement("p");
    label.className = "media-label";
    label.textContent = "视频";
    target.appendChild(label);
    videoButton = document.createElement("button");
    videoButton.className = "video-cover";
    videoButton.type = "button";
    videoButton.innerHTML = '<span class="video-play-symbol" aria-hidden="true">▶</span><span>播放视频</span>';
    videoButton.style.backgroundImage = 'linear-gradient(rgb(20 28 25 / 12%), rgb(20 28 25 / 42%)), url("' + coverUrl(article) + '")';
    videoButton.addEventListener("click", () => playVideo());
    target.appendChild(videoButton);
  }
  if (article.spotifyEpisodeId || article.audioUrl) {
    const label = document.createElement("p");
    label.className = "media-label";
    label.textContent = "音频";
    target.appendChild(label);
  }
  if (article.audioUrl) {
    audio = document.createElement("audio");
    audio.controls = true;
    audio.preload = "none";
    audio.src = article.audioUrl;
    target.appendChild(audio);
    if (article.spotifyEpisodeId) {
      audioToggle = document.createElement("button");
      audioToggle.className = "audio-alternative";
      audioToggle.type = "button";
      audioToggle.textContent = "换用 Spotify 播放";
      audioToggle.addEventListener("click", () => {
        if (spotifyFrame) {
          showNativeAudio();
        } else {
          audio.pause();
          spotifyFrame = document.createElement("iframe");
          spotifyFrame.className = "audio-frame";
          spotifyFrame.src = "https://open.spotify.com/embed/episode/" + encodeURIComponent(article.spotifyEpisodeId);
          spotifyFrame.title = article.title + " · Spotify 音频";
          spotifyFrame.loading = "lazy";
          spotifyFrame.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
          audio.replaceWith(spotifyFrame);
          audioToggle.textContent = "换用原始音频";
        }
      });
      target.appendChild(audioToggle);
    }
  } else if (article.spotifyEpisodeId) {
    const frame = document.createElement("iframe");
    frame.className = "audio-frame";
    frame.src = "https://open.spotify.com/embed/episode/" + encodeURIComponent(article.spotifyEpisodeId);
    frame.title = article.title + " · 音频";
    frame.loading = "lazy";
    frame.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
    target.appendChild(frame);
  }
  if (audio && Array.isArray(article.chapters) && article.chapters.length) {
    const nav = document.createElement("nav");
    nav.className = "media-chapters";
    nav.setAttribute("aria-label", "音视频时间轴");
    const title = document.createElement("p");
    title.className = "media-label";
    title.textContent = "播客时间轴 · 点击跳转音频";
    nav.appendChild(title);
    const list = document.createElement("ol");
    article.chapters.forEach((chapter) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.innerHTML = '<time>' + formatTime(chapter.time) + '</time><span>' + escapeHtml(chapter.title) + '</span>';
      button.addEventListener("click", () => {
        if (audio) {
          const playingVideo = target.querySelector(".video-frame");
          if (playingVideo && videoButton) playingVideo.replaceWith(videoButton);
          showNativeAudio();
          if (audio.readyState >= 1) audio.currentTime = chapter.time;
          else audio.addEventListener("loadedmetadata", () => { audio.currentTime = chapter.time; }, { once: true });
          audio.play().catch(() => {});
        }
      });
      item.appendChild(button);
      list.appendChild(item);
    });
    nav.appendChild(list);
    target.appendChild(nav);
  }
}

async function initArticle(catalog, contentIndex, editorial, featured, guides) {
  const params = new URLSearchParams(location.search);
  const id = document.body.dataset.articleId || params.get("id");
  const published = new Set(contentIndex.published || []);
  const article = catalog.articles.find((entry) => entry.id === id);
  if (!article || !published.has(id)) {
    $("#readerContent").innerHTML = '<p class="empty-state">这篇文章尚未发布，请从首页选择已发布的文章。</p>';
    return;
  }
  const revision = (contentIndex.releases || {})[id];
  const base = revision ? "content/releases/" + encodeURIComponent(id) + "/" + encodeURIComponent(revision) + "/" : "content/";
  const [english, chinese] = await Promise.all([
    loadText(revision ? base + "en.html" : base + "en/" + encodeURIComponent(id) + ".html"),
    document.body.dataset.sourceRevision === revision && $("#panel-zh") ? $("#panel-zh").innerHTML : loadText(revision ? base + "zh.html" : base + "zh/" + encodeURIComponent(id) + ".html"),
  ]);
  const media = { ...article, ...((contentIndex.media || {})[id] || {}) };
  const summary = editorial[id]?.summary || "";
  const guide = guides[id]?.sourceRevision === revision && Array.isArray(guides[id]?.cards)
    && guides[id].cards.length > 1 ? guides[id] : null;
  const hasMedia = Boolean(media.videoId || media.audioUrl || media.spotifyEpisodeId);
  const mediaLabel = !media.videoId ? "收听音频" : media.audioUrl || media.spotifyEpisodeId ? "看视频 / 听音频" : "观看视频";
  const feeds = contentIndex.feeds || {};
  const available = visiblePublishedArticles(catalog, published);
  const mainId = article.duplicateOf && published.has(article.duplicateOf) ? article.duplicateOf : id;
  const articleMap = new Map(available.map(a=>[a.id,a]));
  const path = readingPaths(articleMap).find(([, ,ids])=>ids[0]===params.get("path") && ids.includes(id));
  let trail;
  if (path) {
    const [question, ,ids]=path;
    const order=ids.indexOf(id);
    const next=articleMap.get(ids[order+1]);
    const listUrl="./?path="+ids[0]+"#paths";
    trail = document.createElement("aside");
    trail.className = "trail";
    trail.innerHTML = '<a href="'+listUrl+'">'+question+' · '+(order+1)+' / '+ids.length+'</a>'+
      (next ? '<a href="'+articleUrl(next)+'&amp;path='+ids[0]+'">接着读　'+escapeHtml(next.zhTitle || next.title)+' →</a>' :
        '<a href="'+listUrl+'">读完这组，回到选读 →</a>');
  }
  if (!document.querySelector('link[rel="canonical"]')) {
    const canonical = document.createElement("link");
    canonical.rel = "canonical";
    canonical.href = "https://dankoe.lingfengya.cn/read/" + mainId + ".html";
    document.head.append(canonical);
    const meta=document.createElement("meta");
    meta.name="description"; meta.content=summary; document.head.append(meta);
  }
  const position = available.findIndex((entry) => entry.id === mainId);
  const previous = available[position - 1];
  const next = available[position + 1];
  const pagerLink = (entry, label) => entry ? '<a href="' + articleUrl(entry) +
    '"><span>' + label + '</span><strong>' + escapeHtml(entry.zhTitle || entry.title) + '</strong></a>' : '<span></span>';
  const sources = [sourceRow("文章", article.url, "Dan Koe 文章原址")];
  for (const source of article.alternateSources || []) sources.push(sourceRow("同文另一来源", source.url, source.title));
  if (editorial[id]?.sourceCoverUrl) sources.push(sourceRow("封面", editorial[id].sourceCoverUrl, "Dan Koe 原文配图"));
  if (media.videoId) sources.push(sourceRow("视频", "https://www.youtube.com/watch?v=" + encodeURIComponent(media.videoId), "YouTube 原视频"));
  if (media.audioUrl) sources.push(sourceRow("音频", media.audioUrl, "The Koe Cast 原始 MP3"));
  if (media.podcastEpisodeUrl) sources.push(sourceRow("播客节目", media.podcastEpisodeUrl, media.podcastEpisodeTitle || "The Koe Cast 节目页"));
  if (feeds.podcast && media.audioUrl) sources.push(sourceRow("播客 RSS", feeds.podcast, "The Koe Cast 节目源"));
  if (feeds.articles) sources.push(sourceRow("文章 RSS", feeds.articles, "Dan Koe 文章源"));
  if (media.chapterSourceUrl) sources.push(sourceRow("章节时间", media.chapterSourceUrl, "播客章节来源"));
  document.title = (article.zhTitle || article.title) + " · Dan Koe 中文读本";
  $("#readerContent").innerHTML =
    '<article class="reader-grid"><header class="article-head"><p class="eyebrow">DAN KOE · ' + escapeHtml(article.date || "") +
    (featured[id] ? ' · 重点推荐' : '') + '</p>' +
    '<h1>' + escapeHtml(article.zhTitle || article.title) + '</h1>' +
    '<p class="original-title" lang="en">' + escapeHtml(article.title) + '</p>' +
    '<p class="article-summary">' + escapeHtml(summary) + '</p>' +
    '<div class="article-tools">'+Reader.saveButton(mainId)+
    (hasMedia ? '<a class="listen-link" href="#listen">' + mediaLabel + ' <span aria-hidden="true">↗</span></a>' : '') +
    '</div><img class="article-head-cover" src="' + coverUrl(article) + '" alt="Dan Koe 原文封面" width="1200" height="675">' +
    '</header>' +
    (guide ? '<section class="reader-guide" aria-labelledby="guideTitle"><div class="guide-heading"><h2 id="guideTitle">先读这篇</h2><div class="guide-actions"><span id="guidePosition">01 / ' + String(guide.cards.length).padStart(2, '0') + '</span><button id="guideToggle" class="carousel-toggle" type="button" aria-label="暂停自动轮播" title="暂停自动轮播">Ⅱ</button><button id="guidePrev" type="button" aria-label="上一个要点">←</button><button id="guideNext" type="button" aria-label="下一个要点">→</button></div></div><div id="guideTrack" class="guide-track" aria-label="文章要点">' +
      guide.cards.map((card, index) => '<article class="guide-card"><span class="guide-number">要点 ' + String(index + 1).padStart(2, '0') + '</span><h3>' + escapeHtml(card.title) + '</h3><p>' + escapeHtml(card.text) + '</p><a href="#section-zh-' + Number(card.heading) + '">读这一节 <span aria-hidden="true">→</span></a></article>').join('') + '</div></section>' : '') +
    (hasMedia ? '<details id="listen" class="media-drawer"><summary>' + mediaLabel + '<span>播放器 <span aria-hidden="true">↓</span></span></summary><div id="readerMedia" class="reader-media"></div></details>' : '') +
    '<div class="language-tabs" role="tablist" aria-label="阅读语言">' +
    '<button type="button" role="tab" id="tab-zh" aria-controls="panel-zh" data-lang="zh">中文精读</button>' +
    '<button type="button" role="tab" id="tab-en" aria-controls="panel-en" data-lang="en">英文文稿</button></div>' +
    '<aside id="readerToc" class="reader-toc" aria-label="文章目录" hidden></aside>' +
    '<div class="reader-panels"><div id="panel-zh" class="language-panel article-body" role="tabpanel" aria-labelledby="tab-zh" lang="zh-CN">' + chinese + '</div>' +
    '<div id="panel-en" class="language-panel article-body" role="tabpanel" aria-labelledby="tab-en" lang="en">' +
    english + '</div></div>' +
    '<section class="source-card" aria-labelledby="sourceTitle"><h2 id="sourceTitle">来源与链接</h2><dl>' + sources.join("") + '</dl></section>' +
    '<nav class="article-pagination" aria-label="上一篇与下一篇">' + pagerLink(previous, "上一篇") + pagerLink(next, "下一篇") + '</nav></article>';
  const back = $(".back-link");
  if (document.referrer && back) {
    const prev = new URL(document.referrer);
    const root = new URL("./",document.baseURI);
    if (prev.origin===root.origin && [root.pathname, root.pathname+"index.html"].includes(prev.pathname)) {
      prev.hash="articles"; back.href=prev;
    }
  }
  if (trail) {
    back.href = trail.firstChild.href;
    back.textContent="← "+trail.firstChild.textContent;
    $(".reader-panels").append(trail);
  }
  restoreArticleImages(id);
  if (hasMedia) {
    renderMedia(media);
    function revealMedia() {
      if (location.hash !== "#listen") return;
      $("#listen").open = true;
      requestAnimationFrame(() => $("#listen").scrollIntoView({ block: "start" }));
    }
    revealMedia();
    $(".listen-link")?.addEventListener("click", () => { $("#listen").open = true; });
    window.addEventListener("hashchange", revealMedia);
  }
  const buttons = [...document.querySelectorAll(".language-tabs button")];
  function renderToc(language) {
    const toc = $("#readerToc");
    const headings = [...$("#panel-" + language).querySelectorAll("h2, h3")];
    headings.forEach((heading, index) => { heading.id = "section-" + language + "-" + (index + 1); });
    toc.hidden = headings.length < 2;
    if (toc.hidden) return;
    toc.innerHTML = '<div class="toc-inner"><p>目录</p><ol>' + headings.map((heading, index) => {
      return '<li class="toc-level-' + heading.tagName.toLowerCase() + '"><a href="#' + heading.id + '"><span>' +
        String(index + 1).padStart(2, "0") + '</span>' + escapeHtml(heading.textContent.trim()) + '</a></li>';
    }).join("") + '</ol></div>';
  }
  function selectLanguage(language) {
    const panels = $(".reader-panels");
    const top = $(".language-tabs").getBoundingClientRect().bottom;
    const read = (top-panels.getBoundingClientRect().top)/Math.max(1,panels.offsetHeight);
    const switching = document.querySelector('.language-tabs [aria-selected="true"]')?.dataset.lang;
    buttons.forEach((button) => {
      const active = button.dataset.lang === language;
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
    });
    $("#panel-zh").hidden = language !== "zh";
    $("#panel-en").hidden = language !== "en";
    renderToc(language);
    const url = new URL(location.href);
    if (/^#section-(zh|en)-\d+$/.test(url.hash) && !url.hash.startsWith("#section-" + language + "-")) {
      url.hash = "";
    }
    if (language === "en") url.searchParams.set("lang", "en");
    else url.searchParams.delete("lang");
    history.replaceState(null, "", url);
    // Old versions have different paragraph boundaries. Preserve relative depth.
    if (switching && language !== switching && read>0 && read<1) {
      window.scrollBy({top:panels.getBoundingClientRect().top + read*panels.offsetHeight-top, behavior:"instant"});
    }
  }
  buttons.forEach((button) => button.addEventListener("click", () => selectLanguage(button.dataset.lang)));
  $(".language-tabs").addEventListener("keydown", (event) => {
    const position = buttons.indexOf(event.target);
    if (position < 0) return;
    const next = { ArrowLeft: (position + buttons.length - 1) % buttons.length,
      ArrowRight: (position + 1) % buttons.length, Home: 0, End: buttons.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    buttons[next].click();
    buttons[next].focus();
  });
  const sectionLink = location.hash.match(/^#section-(zh|en)-\d+$/);
  selectLanguage(sectionLink?.[1] || (params.get("lang") === "en" ? "en" : "zh"));
  Reader.track(mainId,revision);
  window.addEventListener("hashchange",()=>{
    const match=location.hash.match(/^#section-(zh|en)-\d+$/);
    if (!match) return;
    if ($("#panel-"+match[1]).hidden) selectLanguage(match[1]);
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  });
  if (sectionLink) requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
  if (guide) {
    const track = $("#guideTrack");
    setupCarousel(track, guide.cards.length, $("#guidePosition"),
      $("#guidePrev"), $("#guideNext"), $("#guideToggle"));
    track.querySelectorAll('a[href^="#section-zh-"]').forEach((link) => link.addEventListener("click", () => selectLanguage("zh")));
  }
}

async function boot() {
  try {
    const [catalog, contentIndex, editorial, featured, guides] = await Promise.all([
      loadJson("data/catalog.json"), loadJson("content/index.json"), loadJson("data/editorial.json"),
      loadJson("data/featured.json"), document.body.dataset.page === "home" ? {} : loadJson("data/guides.json"),
    ]);
    Reader.setItems(visiblePublishedArticles(catalog,new Set(contentIndex.published)),editorial);
    if (document.body.dataset.page === "home") initHome(catalog, contentIndex, editorial, featured);
    else await initArticle(catalog, contentIndex, editorial, featured, guides);
  } catch (error) {
    const target = document.body.dataset.page === "home" ? $("#articleList") : $("#readerContent");
    document.documentElement.classList.remove("waiting");
    if (target.querySelector(".static-index, .article-body")) return;
    target.innerHTML = '<p class="empty-state">正文暂时无法读取，请稍后再试。</p>';
    console.error(error);
  }
}

boot();
