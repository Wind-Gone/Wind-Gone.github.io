/* ==========================================================================
   Wind-Gone · /papers/ 页面独立的 DBHammer 讨论班 PPT 板块
   复用 assets/data/papers.json 里的 dbhammer 数据；宣讲人姓名不渲染。
   ========================================================================== */

(function () {
  "use strict";

  var box = document.getElementById("wg-dbhammer-ppt");
  if (!box) return;

  var src = box.getAttribute("data-src") || "/assets/data/papers.json";
  var listEl = box.querySelector('[data-role="list"]');
  var metaEl = box.querySelector('[data-role="meta"]');
  var searchEl = box.querySelector('[data-role="search"]');
  var data = null;
  var keyword = "";
  var timer = null;

  function fmt(n) {
    return Number(n || 0).toLocaleString("en-US");
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function venueColor(venue) {
    var key = String(venue).replace(/\s*\d{2,4}$/, "").trim().toUpperCase();
    var colors = {
      VLDB: "#FF1493", PVLDB: "#FF1493", SIGMOD: "#FF4500", ICDE: "#008000",
      ARXIV: "#0AA87A", OSDI: "#7B68EE", SOSP: "#7B68EE", FAST: "#0E9BB5"
    };
    if (colors[key]) return colors[key];
    var h = 0;
    for (var i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 100003;
    var extra = ["#7B68EE", "#0E9BB5", "#C2410C", "#2563EB", "#059669", "#C026D3"];
    return extra[h % extra.length];
  }

  function render() {
    if (!data) return;
    var repo = (data.repos || []).filter(function (r) {
      return r.key === "dbhammer";
    })[0];
    if (!repo) {
      metaEl.textContent = "DBHammer PPT 数据暂不可用";
      return;
    }

    var q = keyword.trim().toLowerCase();
    var shown = 0;
    listEl.innerHTML = "";

    repo.tree.forEach(function (node) {
      var items = node.items.filter(function (it) {
        if (!q) return true;
        var hay = (it.title + " " + (it.alias || "") + " " + (it.venues || []).join(" ")).toLowerCase();
        return hay.indexOf(q) !== -1;
      });
      if (!items.length) return;
      shown += items.length;

      var details = document.createElement("details");
      details.className = "pp__sec pp__sec--d0";
      details.open = true;
      details.innerHTML =
        '<summary class="pp__section-title"><span class="pp__sec-name">' +
        escapeHtml(node.name) +
        ' 年分享</span><span class="pp__sec-count">' +
        fmt(items.length) +
        "</span></summary>";

      var wrap = document.createElement("div");
      wrap.className = "ppt-table-wrap";
      var table = document.createElement("table");
      table.className = "ppt-table";
      table.innerHTML =
        "<thead><tr><th>分享日期</th><th>论文题目</th><th>发表会议</th><th>资料</th></tr></thead>";

      var tbody = document.createElement("tbody");
      items.forEach(function (it) {
        var tr = document.createElement("tr");
        var title = it.url
          ? '<a class="ppt-title" href="' + escapeHtml(it.url) +
            '" target="_blank" rel="noopener" title="打开 PPT">' + escapeHtml(it.title) + "</a>"
          : '<span class="ppt-title">' + escapeHtml(it.title) + "</span>";
        var venue = (it.venues || []).length
          ? '<span class="pp__badge" style="--v:' + venueColor(it.venues[0]) + '">' +
            escapeHtml(it.venues[0]) + "</span>"
          : '<span class="ppt-none">—</span>';
        function linkHtml(label, url) {
          var icon = label.toLowerCase() === "pdf" ? "fa-file-pdf" : "fa-file-powerpoint";
          return '<a class="pp__link" href="' + escapeHtml(url) +
            '" target="_blank" rel="noopener"><i class="fa-solid ' + icon +
            '" aria-hidden="true"></i>' + escapeHtml(label) + "</a>";
        }
        var links = (it.links || [])
          .map(function (l) {
            return linkHtml(l.label, l.url);
          })
          .join("");
        links += linkHtml("PPT", it.url);

        /* 宣讲人姓名默认注释掉：it.presenter 不参与渲染 */
        tr.innerHTML =
          '<td class="ppt-date">' + escapeHtml(it.alias || "—") + "</td>" +
          '<td class="ppt-name">' + title + "</td>" +
          '<td class="ppt-venue">' + venue + "</td>" +
          '<td class="ppt-links">' + links + "</td>";
        tbody.appendChild(tr);
      });

      table.appendChild(tbody);
      wrap.appendChild(table);
      details.appendChild(wrap);
      listEl.appendChild(details);
    });

    metaEl.textContent =
      (q ? "显示 " : "共 ") +
      fmt(shown) +
      " 场" +
      (q ? "（已筛选）" : "") +
      " · 数据更新于 " +
      (data.generated_at || "-");
  }

  if (searchEl) {
    searchEl.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        keyword = searchEl.value.trim().toLowerCase();
        render();
      }, 140);
    });
  }

  fetch(src, { cache: "no-cache" })
    .then(function (r) {
      return r.json();
    })
    .then(function (json) {
      data = json;
      render();
    })
    .catch(function () {
      metaEl.textContent = "PPT 数据加载失败";
      listEl.innerHTML = '<div class="pp__empty">数据文件暂时取不到，可以直接去 GitHub 仓库浏览。</div>';
    });
})();
