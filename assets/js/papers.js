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
  var venueEl = box.querySelector('[data-role="venue"]');
  var sortEl = box.querySelector('[data-role="sort"]');
  var expandEl = box.querySelector('[data-role="expand"]');
  var collapseEl = box.querySelector('[data-role="collapse"]');

  var data = null;
  var active = "";
  var keyword = "";
  var venue = "";
  var sortMode = "readme"; /* readme | year */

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

  function currentRepo() {
    var found = data.repos[0];
    data.repos.forEach(function (r) {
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

  function matches(item) {
    if (venue && item.venues.indexOf(venue) === -1) return false;
    if (!keyword) return true;
    var hay = (item.title + " " + (item.alias || "")).toLowerCase();
    return hay.indexOf(keyword) !== -1;
  }

  function byYearDesc(a, b) {
    return (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title);
  }

  /* 递归打标记：过滤 + 排序 + 统计每层实际显示数 */
  function decorate(node) {
    var items = node.items.filter(matches);
    if (sortMode === "year") items = items.slice().sort(byYearDesc);
    node._items = items;

    var total = items.length;
    node.children.forEach(function (child) {
      total += decorate(child);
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

      li.innerHTML =
        title +
        (it.alias ? '<span class="pp__alias">' + escapeHtml(it.alias) + "</span>" : "") +
        (it.venues || [])
          .map(function (v) {
            return (
              '<span class="pp__badge" style="--v:' +
              venueColor(v) +
              '">' +
              escapeHtml(v) +
              "</span>"
            );
          })
          .join("") +
        (it.code
          ? '<a class="pp__code" href="' +
            escapeHtml(it.code) +
            '" target="_blank" rel="noopener" title="Code">code</a>'
          : "");

      ol.appendChild(li);
    });

    return ol;
  }

  /* 按 README 的标题层级递归渲染：每级都是可折叠的 <details> */
  function renderNode(node, depth, forceOpen) {
    if (!node._shown) return null;

    var wrap = document.createElement(node.name ? "details" : "section");
    wrap.className = "pp__sec pp__sec--d" + Math.min(depth, 3);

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
    var shown = decorate(
      { items: [], children: repo.tree, _items: [], _shown: 0, name: "", level: 1 }
    );

    listEl.innerHTML = "";
    if (!shown) {
      listEl.innerHTML =
        '<div class="pp__empty">没有匹配的论文，换个关键词或会议试试。</div>';
    } else {
      var forceOpen = !!(keyword || venue);
      repo.tree.forEach(function (node) {
        var el = renderNode(node, 0, forceOpen);
        if (el) listEl.appendChild(el);
      });
    }

    var filtered = keyword || venue;
    metaEl.textContent =
      (filtered ? "显示 " : "共 ") +
      fmt(shown) +
      " 篇" +
      (filtered ? "（已筛选）" : "") +
      " · " +
      repo.label +
      " · 数据更新于 " +
      (data.generated_at || "-");
  }

  function renderTabs() {
    tabsEl.innerHTML = data.repos
      .map(function (r) {
        var cls = r.key === active ? "pp__tab is-active" : "pp__tab";
        return (
          '<button type="button" class="' + cls + '" data-repo="' + r.key + '">' +
          escapeHtml(r.label) + "<span>" + fmt(r.count) + "</span></button>"
        );
      })
      .join("");
  }

  function renderVenues() {
    var repo = currentRepo();
    var opts = ['<option value="">All venues</option>'];
    Object.keys(repo.venues || {}).forEach(function (v) {
      opts.push('<option value="' + escapeHtml(v) + '">' + escapeHtml(v) + "</option>");
    });
    venueEl.innerHTML = opts.join("");
    venueEl.value = venue;
  }

  function renderFooter() {
    footerEl.innerHTML = data.repos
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
    venue = "";
    renderTabs();
    renderVenues();
    render();
    var url = new URL(location.href);
    url.searchParams.set("repo", active);
    history.replaceState(null, "", url.toString());
  });

  var timer = null;
  searchEl.addEventListener("input", function () {
    clearTimeout(timer);
    timer = setTimeout(function () {
      keyword = searchEl.value.trim().toLowerCase();
      render();
    }, 140);
  });

  venueEl.addEventListener("change", function () {
    venue = venueEl.value;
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

  fetch(src, { cache: "no-cache" })
    .then(function (r) {
      return r.json();
    })
    .then(function (json) {
      data = json;
      var want = repoFromQuery();
      active = data.repos.some(function (r) {
        return r.key === want;
      })
        ? want
        : data.repos[0].key;

      metaEl.textContent = "共 " + fmt(data.total) + " 篇 · 加载中…";
      if (sortEl) sortEl.value = sortMode;
      renderTabs();
      renderVenues();
      render();
      renderFooter();
    })
    .catch(function () {
      metaEl.textContent = "论文数据加载失败";
      listEl.innerHTML =
        '<div class="pp__empty">数据文件暂时取不到，可以直接去 GitHub 仓库浏览。</div>';
    });
})();
