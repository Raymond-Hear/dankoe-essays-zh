(function () {
  document.documentElement.classList.add("waiting","js");
  const storageKey = "dan-koe-theme";
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  let saved;
  try { saved = localStorage.getItem(storageKey); } catch (_) {}
  let followsSystem = saved !== "light" && saved !== "dark";
  const setTheme = (theme) => { document.documentElement.dataset.theme = theme; };
  setTheme(followsSystem ? (media.matches ? "dark" : "light") : saved);

  media.addEventListener?.("change", (event) => {
    if (!followsSystem) return;
    setTheme(event.matches ? "dark" : "light");
    updateThemeButtons();
  });

  function updateThemeButtons() {
    const dark = document.documentElement.dataset.theme === "dark";
    document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
      button.setAttribute("aria-label", dark ? "切换到日间模式" : "切换到夜间模式");
      button.setAttribute("aria-pressed", String(dark));
      button.title = dark ? "切换到日间模式" : "切换到夜间模式";
      const symbol = button.querySelector(".theme-symbol");
      if (!symbol.querySelector("svg")) symbol.textContent = dark ? "☀" : "☾";
      button.querySelector(".theme-text").textContent = dark ? "日间" : "夜间";
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    updateThemeButtons();
    document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
      button.addEventListener("click", () => {
        const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        followsSystem = false;
        setTheme(next);
        try { localStorage.setItem(storageKey, next); } catch (_) {}
        updateThemeButtons();
      });
    });

    const statsSlots = document.querySelectorAll("[data-site-stats]");
    if (statsSlots.length) {
      fetch("data/catalog.json")
        .then((response) => (response.ok ? response.json() : null))
        .then(async (catalog) => {
          if (!catalog) return;
          let stats = catalog.stats;
          if (!stats) {
            const response = await fetch("content/index.json");
            if (!response.ok) return;
            const published = new Set((await response.json()).published);
            const articles = catalog.articles.filter((article) => article.access === "public");
            stats = {
              publicTotal: articles.filter((article) => !article.duplicateOf).length,
              translated: articles.filter((article) => published.has(article.id)
                && !published.has(article.duplicateOf)).length,
              since: articles.map((article) => article.date?.slice(0, 4)).filter(Boolean).sort()[0],
            };
          }
          if (!stats) return;
          const text = [
            stats.publicTotal ? stats.publicTotal + " 篇公开长文" : "",
            stats.translated ? stats.translated + " 篇中文精读" : "",
            stats.since ? stats.since + " 年至今" : "",
          ].filter(Boolean).join(" · ");
          statsSlots.forEach((slot) => { slot.textContent = text; });
        })
        .catch(() => {});
    }

    const bookActions = document.querySelectorAll("[data-local-book]");
    if (bookActions.length && ["127.0.0.1", "localhost"].includes(location.hostname)) {
      fetch("/api/private/books")
        .then((response) => response.ok ? response.json() : null)
        .then((data) => {
          for (const actions of bookActions) {
            if (!data?.books.some((book) => book.id === actions.dataset.localBook && book.sections > 0)) continue;
            const link = document.createElement("a");
            link.href = "private-book.html?id=" + encodeURIComponent(actions.dataset.localBook);
            link.textContent = "在这台电脑上阅读";
            actions.append(link);
          }
        })
        .catch(() => {});
    }

    const topButton = document.querySelector("[data-back-to-top]");
    const dock = document.querySelector("[data-contact-dock]");
    const card = document.querySelector("[data-contact-card]");
    const triggers = document.querySelectorAll("[data-contact-toggle]");

    if (dock && card) {
      let closeTimer = 0;
      let pinned = false;
      const hoverable = window.matchMedia("(hover: hover)");
      const apply = (open) => {
        dock.classList.toggle("is-open", open);
        if (!open) pinned = false;
        card.setAttribute("aria-hidden", String(!open));
        triggers.forEach((trigger) => trigger.setAttribute("aria-expanded", String(open)));
      };
      const openDock = () => {
        window.clearTimeout(closeTimer);
        apply(true);
      };
      const closeDock = () => {
        window.clearTimeout(closeTimer);
        apply(false);
      };
      const closeLater = () => {
        window.clearTimeout(closeTimer);
        if (!pinned) closeTimer = window.setTimeout(() => apply(false), 170);
      };
      dock.addEventListener("pointerenter", () => { if (hoverable.matches) openDock(); });
      dock.addEventListener("pointerleave", () => { if (hoverable.matches) closeLater(); });
      dock.addEventListener("focusin", (event) => {
        if (event.target.matches(":focus-visible")) openDock();
      });
      dock.addEventListener("focusout", (event) => {
        if (!dock.contains(event.relatedTarget)) closeLater();
      });
      triggers.forEach((trigger) => {
        trigger.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (pinned) closeDock();
          else { pinned = true; openDock(); }
        });
      });
      document.addEventListener("click", (event) => {
        if (!dock.contains(event.target)) closeDock();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") closeDock();
      });
    }

    const mentions = document.querySelectorAll("[data-qr-mention]");
    if (mentions.length) {
      const closeMentions = () => mentions.forEach((item) => item.classList.remove("is-open"));
      mentions.forEach((mention) => {
        mention.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          const opened = mention.classList.contains("is-open");
          closeMentions();
          if (!opened) mention.classList.add("is-open");
        });
      });
      document.addEventListener("click", (event) => {
        if (!event.target.closest("[data-qr-mention]")) closeMentions();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") closeMentions();
      });
    }

    if (!topButton) return;
    let scheduled = false;
    const updateTopButton = () => {
      topButton.hidden = window.scrollY < 180;
      if (dock) dock.classList.toggle("is-flush", topButton.hidden);
      scheduled = false;
    };
    window.addEventListener("scroll", () => {
      if (!scheduled) {
        scheduled = true;
        requestAnimationFrame(updateTopButton);
      }
    }, { passive: true });
    topButton.addEventListener("click", () => window.scrollTo({
      top: 0,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    }));
    updateTopButton();
  });
})();
