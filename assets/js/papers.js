/* ==========================================================================
   Wind-Gone · 站内论文索引
   数据来自 assets/data/papers.json（scripts/fetch_papers.py 每日同步）
   严格按 README 的多级标题结构渲染：## → ### → #### → #####
   支持：分类标签页 / 标题搜索 / 会议筛选 / 排序（README 顺序 或 年份降序）
   ========================================================================== */

(function () {
  "use strict";

  var box = document.getElementById("wg-papers");
  if (!box) return;

  var src = box.getAttribute("data-src") || "/assets/data/papers.json";
  var tabsEl = box.querySelector('[data-role="tabs"]');
  var listEl = box.querySelector('[data-role="list"]');
  var metaEl = box.querySelector('[data-role="meta"]');
  var footerEl = box.querySelector('[data-role="footer"]');
  var searchEl = box.querySelector('[data-role="search"]');
  var chipsEl = box.querySelector('[data-role="chips"]');
  var clearEl = box.querySelector('[data-role="clear"]');
  var sortEl = box.querySelector('[data-role="sort"]');
  var expandEl = box.querySelector('[data-role="expand"]');
  var collapseEl = box.querySelector('[data-role="collapse"]');

  var data = null;
  var active = "";
  var keyword = "";
  var sortMode = "readme"; /* readme | year */

  /* 宣讲人姓名默认注释掉；如需展示改为 true */
  var SHOW_PRESENTER = false;

  /* 界面语言（由导航栏的翻译按钮切换） */
  var UI = {
    en: {
      industry: "Industry",
      all: "All",
      placeholder: "Search title / venue / year, e.g. VLDB 23, 2025, cardinality",
      expand: "Expand all",
      collapse: "Collapse all",
      sortReadme: "README order",
      sortYear: "Year ↓",
      metaAll: "Total ",
      metaFiltered: "Showing ",
      unit: " papers",
      unitFiltered: " papers (filtered)",
      updated: " · updated ",
      empty: "No matching papers. Try another keyword or venue.",
      emptyData: "Data file unavailable — you can browse the repositories on GitHub.",
      jumpPapers: "Paper Lists",
      jumpDiscussions: "Group Discussion",
      discNote: "Data from DBHammer Lab's daily group meetings, School of Data Science, DBHammer/PaperDiscussion. Slides are for personal study only; please cite the source if referenced.",
      intro: "这里汇总了我维护的 <strong>OLAP</strong>、<strong>AI4DB</strong> 以及科技巨头<strong>前沿工程实践</strong>论文列表，每天从源仓库自动同步，站内即可按会议筛选、按标题检索，无需跳转 GitHub。",
      secPapers: "Paper Lists (论文列表)",
      secDiscussions: "Group Discussion (组会分享)"
    },
    zh: {
      industry: "行业实践",
      all: "全部",
      placeholder: "搜索标题 / 会议 / 年份，如 VLDB 23、2025、cardinality",
      expand: "展开全部",
      collapse: "收起全部",
      sortReadme: "README 顺序",
      sortYear: "年份 ↓",
      metaAll: "共 ",
      metaFiltered: "显示 ",
      unit: " 篇",
      unitFiltered: " 篇（已筛选）",
      updated: " · 数据更新于 ",
      empty: "没有匹配的论文，换个关键词或会议试试。",
      emptyData: "数据文件暂时取不到，可以直接去 GitHub 仓库浏览。",
      jumpPapers: "论文列表",
      jumpDiscussions: "组会分享",
      discNote: "数据来自数据学院 DBHammer 实验室日常组会，DBHammer/PaperDiscussion，PPT 仅限个人学习交流，如有参考请注明来源。",
      intro: "A curated, searchable index of papers I maintain for <strong>OLAP</strong>, <strong>AI4DB</strong> and <strong>cutting-edge industry practices</strong>. Synced daily from the source repositories, rendered here so you can search and filter by venue without leaving the site.",
      secPapers: "论文列表 (Paper Lists)",
      secDiscussions: "组会分享 (Group Discussion)"
    }
  };
  var uiLang = "en";
  function t() {
    return UI[uiLang];
  }
  function repoLabel(r) {
    return r.key === "industry" ? t().industry : r.label;
  }

  function fmt(n) {
    return Number(n || 0).toLocaleString("en-US");
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function repoFromQuery() {
    var m = /[?&]repo=([a-z0-9]+)/i.exec(location.search);
    return m ? m[1].toLowerCase() : "";
  }

  /* DBHammer PPT 有独立板块，不再混进论文列表的标签页 */
  function paperRepos() {
    return (data.repos || []).filter(function (r) {
      return r.key !== "dbhammer";
    });
  }

  function currentRepo() {
    var repos = paperRepos();
    var found = repos[0];
    repos.forEach(function (r) {
      if (r.key === active) found = r;
    });
    return found;
  }

  /* 沿用个人主页里论文标签的配色，其余会议用确定性哈希分配新色 */
  var VENUE_COLORS = {
    VLDB: "#FF1493",
    PVLDB: "#FF1493",
    VLDBJ: "#FF1493",
    "VLDB JOURNAL": "#FF1493",
    SIGMOD: "#FF4500",
    "SIGMOD DEMO": "#FF4500",
    ICDE: "#008000",
    TKDE: "#A89500",
    "JOURNAL OF SOFTWARE": "#0093B5",
    JOS: "#0093B5",
    BIGDATA: "#2525CD",
    NDBC: "#0AA87A",
    ARXIV: "#0AA87A",
    PREPRINTS: "#0AA87A",
    DASFAA: "#E07B00",
    "DIGITAL ECONOMY & SUSTAINABLE DEVELOPMENT": "#7B68EE"
  };

  var EXTRA_COLORS = [
    "#7B68EE", "#0E9BB5", "#0EA5A5", "#C2410C", "#2563EB",
    "#9333EA", "#059669", "#C026D3", "#4F46E5", "#65A30D",
    "#E11D48", "#0891B2"
  ];

  function venueColor(venue) {
    var key = String(venue).replace(/\s*\d{2,4}$/, "").trim().toUpperCase();
    if (VENUE_COLORS[key]) return VENUE_COLORS[key];
    var h = 0;
    for (var i = 0; i < key.length; i++) {
      h = (h * 31 + key.charCodeAt(i)) % 100003;
    }
    return EXTRA_COLORS[h % EXTRA_COLORS.length];
  }

  function parseQuery(q) {
    return String(q || "")
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .map(function (t) {
        if (/^20\d{2}$/.test(t)) return { type: "year", value: Number(t) };
        if (/^\d{2}$/.test(t)) return { type: "year", value: 2000 + Number(t) };
        return { type: "text", value: t };
      });
  }

  function matches(item, tokens) {
    for (var i = 0; i < tokens.length; i++) {
      var tk = tokens[i];
      if (tk.type === "year") {
        if (!item.year || item.year !== tk.value) return false;
        continue;
      }
      var venueHit = (item.venues || []).some(function (v) {
        return v.toLowerCase().indexOf(tk.value) !== -1;
      });
      var textHit =
        (item.title + " " + (item.alias || "")).toLowerCase().indexOf(tk.value) !== -1;
      if (!venueHit && !textHit) return false;
    }
    return true;
  }

  function byYearDesc(a, b) {
    return (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title);
  }

  /* 递归打标记：过滤 + 排序 + 统计每层实际显示数 */
  function decorate(node, tokens) {
    var items = node.items.filter(function (it) {
      return matches(it, tokens);
    });
    if (sortMode === "year") items = items.slice().sort(byYearDesc);
    node._items = items;

    var total = items.length;
    node.children.forEach(function (child) {
      total += decorate(child, tokens);
    });
    node._shown = total;
    return total;
  }

  function buildList(items) {
    var ol = document.createElement("ol");
    ol.className = "pp__items";

    items.forEach(function (it) {
      var li = document.createElement("li");

      var title = it.url
        ? '<a class="pp__title" href="' +
          escapeHtml(it.url) +
          '" target="_blank" rel="noopener">' +
          escapeHtml(it.title) +
          "</a>"
        : '<span class="pp__title pp__title--plain">' + escapeHtml(it.title) + "</span>";

      var badges = (it.venues || [])
        .map(function (v) {
          return (
            '<span class="pp__badge" style="--v:' +
            venueColor(v) +
            '">' +
            escapeHtml(v) +
            "</span>"
          );
        })
        .join("");

      li.innerHTML =
        badges +
        title +
        (it.alias ? '<span class="pp__alias">' + escapeHtml(it.alias) + "</span>" : "") +
        (it.links || [])
          .map(function (l) {
            return (
              '<a class="pp__link" href="' +
              escapeHtml(l.url) +
              '" target="_blank" rel="noopener">' +
              escapeHtml(l.label) +
              "</a>"
            );
          })
          .join("") +
        (SHOW_PRESENTER && it.presenter
          ? '<span class="pp__presenter">' + escapeHtml(it.presenter) + "</span>"
          : "") +
        (it.code
          ? '<a class="pp__code" href="' +
            escapeHtml(it.code) +
            '" target="_blank" rel="noopener" title="Code">code</a>'
          : "");

      ol.appendChild(li);
    });

    return ol;
  }

  var tocSeq = 0;

  /* 按 README 的标题层级递归渲染：每级都是可折叠的 <details> */
  function renderNode(node, depth, forceOpen) {
    if (!node._shown) return null;

    var wrap = document.createElement(node.name ? "details" : "section");
    wrap.className = "pp__sec pp__sec--d" + Math.min(depth, 3);
    if (node.name) wrap.id = "pp-sec-" + ++tocSeq;

    if (node.name) {
      wrap.open = true; /* 默认全部展开 */
      var head = document.createElement("summary");
      head.className = "pp__section-title";
      head.innerHTML =
        '<span class="pp__sec-name">' +
        escapeHtml(node.name) +
        '</span><span class="pp__sec-count">' +
        fmt(node._shown) +
        "</span>";
      wrap.appendChild(head);
    }

    if (node._items.length) wrap.appendChild(buildList(node._items));

    node.children.forEach(function (child) {
      var el = renderNode(child, depth + 1, forceOpen);
      if (el) wrap.appendChild(el);
    });

    return wrap;
  }

  function render() {
    var repo = currentRepo();
    var tokens = parseQuery(keyword);
    var shown = decorate(
      { items: [], children: repo.tree, _items: [], _shown: 0, name: "", level: 1 },
      tokens
    );

    listEl.innerHTML = "";
    if (!shown) {
      listEl.innerHTML =
        '<div class="pp__empty">' + t().empty + "</div>";
    } else {
      var forceOpen = !!keyword;
      repo.tree.forEach(function (node) {
        var el = renderNode(node, 0, forceOpen);
        if (el) listEl.appendChild(el);
      });
    }

    var filtered = !!keyword;
    metaEl.textContent =
      (filtered ? t().metaFiltered : t().metaAll) +
      fmt(shown) +
      (filtered ? t().unitFiltered : t().unit) +
      " · " +
      repoLabel(repo) +
      t().updated +
      (data.generated_at || "-");
  }

  function renderTabs() {
    tabsEl.innerHTML = paperRepos()
      .map(function (r) {
        var cls = r.key === active ? "pp__tab is-active" : "pp__tab";
        return (
          '<button type="button" class="' + cls + '" data-repo="' + r.key + '">' +
          escapeHtml(repoLabel(r)) + "<span>" + fmt(r.count) + "</span></button>"
        );
      })
      .join("");
  }

  /* 年份按钮：从旧到新由冷到暖 */
  var YEAR_COLORS = [
    "#64748B", "#0EA5E9", "#0D9488", "#65A30D",
    "#D97706", "#EA580C", "#DB2777", "#7C3AED"
  ];

  function yearColor(year, allYears) {
    var idx = allYears.indexOf(String(year));
    if (idx < 0) idx = 0;
    return YEAR_COLORS[idx % YEAR_COLORS.length];
  }

  function renderChips() {
    var f = data.filters || {};
    var years = Object.keys(f.years || {}).sort().reverse();
    var html =
      '<button type="button" class="pp__chip pp__chip--all is-active" data-q="">' +
      t().all +
      "</button>";

    Object.keys(f.venues || {}).forEach(function (k) {
      html +=
        '<button type="button" class="pp__chip" data-q="' +
        escapeHtml(k) +
        '" style="--v:' +
        venueColor(k) +
        '">' +
        escapeHtml(k) +
        "<span>" +
        f.venues[k] +
        "</span></button>";
    });
    years.forEach(function (k) {
      html +=
        '<button type="button" class="pp__chip pp__chip--year" data-q="' +
        k +
        '" style="--v:' +
        yearColor(k, years) +
        '">' +
        k +
        "<span>" +
        f.years[k] +
        "</span></button>";
    });

    chipsEl.innerHTML = html;
    syncChips();
  }

  function syncChips() {
    Array.prototype.forEach.call(chipsEl.querySelectorAll(".pp__chip"), function (c) {
      c.classList.toggle("is-active", c.getAttribute("data-q") === keyword);
    });
  }

  function renderFooter() {
    footerEl.innerHTML = paperRepos()
      .map(function (r) {
        var owner = r.repo.replace(/^https?:\/\/github\.com\//, "");
        return (
          '<a class="pp__repo" href="' + escapeHtml(r.repo) +
          '" target="_blank" rel="noopener">' + escapeHtml(owner) + " ↗</a>"
        );
      })
      .join("");
  }

  /* ------------------------------------------------------------ 事件 */

  tabsEl.addEventListener("click", function (e) {
    var btn = e.target.closest(".pp__tab");
    if (!btn) return;
    active = btn.getAttribute("data-repo");
    renderTabs();
    render();
    var url = new URL(location.href);
    url.searchParams.set("repo", active);
    history.replaceState(null, "", url.toString());
    if (window.wgTocLang) window.wgTocLang(uiLang);
  });

  var timer = null;
  searchEl.addEventListener("input", function () {
    clearTimeout(timer);
    timer = setTimeout(function () {
      keyword = searchEl.value.trim().toLowerCase();
      syncChips();
      render();
    }, 140);
  });

  clearEl.addEventListener("click", function () {
    searchEl.value = "";
    keyword = "";
    syncChips();
    render();
    searchEl.focus();
  });

  chipsEl.addEventListener("click", function (e) {
    var chip = e.target.closest(".pp__chip");
    if (!chip) return;
    keyword = (chip.getAttribute("data-q") || "").toLowerCase();
    searchEl.value = keyword;
    syncChips();
    render();
  });

  function setAllOpen(open) {
    Array.prototype.forEach.call(
      listEl.querySelectorAll("details"),
      function (d) {
        d.open = open;
      }
    );
  }

  if (expandEl) {
    expandEl.addEventListener("click", function () {
      setAllOpen(true);
    });
  }

  if (collapseEl) {
    collapseEl.addEventListener("click", function () {
      setAllOpen(false);
    });
  }

  if (sortEl) {
    sortEl.addEventListener("change", function () {
      sortMode = sortEl.value;
      render();
    });
  }

  /* ------------------------------------------------------------ 启动 */

  window.wgVenueColor = venueColor;
  window.wgPapersSwitch = function (key) {
    if (data) switchRepo(key);
  };

  window.wgPapersLang = function (lang) {
    uiLang = lang === "zh" ? "zh" : "en";
    var T = t();

    Array.prototype.forEach.call(document.querySelectorAll("[data-i18n]"), function (el) {
      var key = el.getAttribute("data-i18n");
      if (T[key] === undefined) return;
      /* intro 含 <strong> 等标记，其余条目是纯文本 */
      if (key === "intro") el.innerHTML = T[key];
      else el.textContent = T[key];
    });
    if (window.wgDiscussionsLang) window.wgDiscussionsLang(uiLang);
    searchEl.placeholder = T.placeholder;
    expandEl.textContent = T.expand;
    collapseEl.textContent = T.collapse;
    if (sortEl && sortEl.options.length >= 2) {
      sortEl.options[0].textContent = T.sortReadme;
      sortEl.options[1].textContent = T.sortYear;
    }
    if (data) {
      renderTabs();
      renderChips();
      render();
    }
  };

  if (expandEl) expandEl.textContent = t().expand;
  if (collapseEl) collapseEl.textContent = t().collapse;
  searchEl.placeholder = t().placeholder;

  fetch(src, { cache: "no-cache" })
    .then(function (r) {
      return r.json();
    })
    .then(function (json) {
      data = json;
      window.wgPapersData = data;
      var want = repoFromQuery();
      active = paperRepos().some(function (r) {
        return r.key === want;
      })
        ? want
        : paperRepos()[0].key;

      window.wgPaperCount = fmt(data.total);
      var jumpCount = document.querySelector('[data-role="jump-papers-count"]');
      if (jumpCount) jumpCount.textContent = window.wgPaperCount;
      var secCount = document.querySelector('[data-role="sec-papers-count"]');
      if (secCount) secCount.textContent = window.wgPaperCount;
      metaEl.textContent = "共 " + fmt(data.total) + " 篇 · 加载中…";
      if (sortEl) sortEl.value = sortMode;
      window.wgPapersActive = active;
      renderTabs();
      renderChips();
      render();
      renderFooter();
      tocSeq = 0;
      if (window.wgTocLang) window.wgTocLang(uiLang);
    })
    .catch(function () {
      metaEl.textContent = "论文数据加载失败";
      listEl.innerHTML =
        '<div class="pp__empty">' + t().emptyData + "</div>";
    });
})();
