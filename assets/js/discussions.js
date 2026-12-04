/* ==========================================================================
   Wind-Gone · DBHammer 组会分享（与论文列表同页、同格式）
   数据来自 assets/data/discussions.json（每周同步脚本生成）
   ========================================================================== */

(function () {
  "use strict";

  var box = document.getElementById("wg-discussions");
  if (!box) return;

  var src = box.getAttribute("data-src") || "/assets/data/discussions.json";
  var listEl = box.querySelector('[data-role="list"]');
  var metaEl = box.querySelector('[data-role="meta"]');
  var lang = "en";

  var I18N = {
    en: {
      meta: function (n, dates) {
        return (
          "Group discussions · " +
          n +
          " talks · latest " +
          (dates[0] || "-") +
          " · updated "
        );
      },
      ppt: "PPT",
      pdf: "PDF",
      failed: "Discussion data unavailable."
    },
    zh: {
      meta: function (n, dates) {
        return (
          "组会分享 · " +
          n +
          " 场 · 最近 " +
          (dates[0] || "-") +
          " · 更新于 "
        );
      },
      ppt: "PPT",
      pdf: "PDF",
      failed: "组会数据暂时取不到。"
    }
  };

  function t() {
    return I18N[lang];
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function venueColor(v) {
    if (window.wgVenueColor) return window.wgVenueColor(v);
    return "#52adc8";
  }

  function render(rows, meta) {
    var head =
      "<thead><tr>" +
      (lang === "zh"
        ? "<th>时间</th><th>题目</th><th>会议</th><th>年份</th><th>链接</th>"
        : "<th>Date</th><th>Title</th><th>Venue</th><th>Year</th><th>Links</th>") +
      "</tr></thead>";

    var body = rows
      .map(function (r) {
        var badge = r.venues && r.venues.length
          ? r.venues
              .map(function (v) {
                return (
                  '<span class="pp__badge" style="--v:' +
                  venueColor(v) +
                  '">' +
                  esc(v) +
                  "</span>"
                );
              })
              .join("")
          : '<span class="pp__badge pp__badge--empty">—</span>';

        var title = r.pdf
          ? '<a class="pp__title" href="' +
            esc(r.pdf) +
            '" target="_blank" rel="noopener">' +
            esc(r.title) +
            "</a>"
          : '<span class="pp__title pp__title--plain">' + esc(r.title) + "</span>";

        function iconLink(label, url, icon) {
          return (
            '<a class="pp__code pp__link--' +
            (String(label).toUpperCase().indexOf("PPT") >= 0 ? "ppt" : "pdf") +
            '" href="' +
            esc(url) +
            '" target="_blank" rel="noopener" title="' +
            esc(label) +
            '" aria-label="' +
            esc(label) +
            '"><i class="fa-solid ' +
            icon +
            '" aria-hidden="true"></i></a>'
          );
        }

        var links = "";
        if (r.pdf) links += iconLink(t().pdf, r.pdf, "fa-file-pdf");
        if (r.ppt) links += iconLink(t().ppt, r.ppt, "fa-file-powerpoint");

        return (
          "<tr>" +
          "<td class=\"pp-disc__date\">" + esc(r.date) + "</td>" +
          "<td>" + title + "</td>" +
          "<td>" + badge + "</td>" +
          "<td class=\"pp-disc__year\">" + (r.year || "—") + "</td>" +
          "<td class=\"pp-disc__links\">" + (links || "—") + "</td>" +
          "</tr>"
        );
      })
      .join("");

    listEl.innerHTML =
      '<div class="pp-disc__table-wrap"><table class="pp-disc__table">' +
      head +
      "<tbody>" +
      body +
      "</tbody></table></div>";

    var dates = rows.map(function (r) {
      return r.date;
    });
    metaEl.textContent = t().meta(rows.length, dates) + (meta.generated_at || "-");
  }

  /* 页内导航：滚动时高亮当前板块 */
  function initJump() {
    var links = document.querySelectorAll(".pp-jump [data-jump]");
    if (!links.length || !("IntersectionObserver" in window)) return;

    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          Array.prototype.forEach.call(links, function (a) {
            a.classList.toggle(
              "is-active",
              a.getAttribute("data-jump") === entry.target.id
            );
          });
        });
      },
      { rootMargin: "-20% 0px -70% 0px" }
    );

    var paperSection = document.getElementById("paper-lists");
    var discSection = document.getElementById("discussions");
    if (paperSection) observer.observe(paperSection);
    if (discSection) observer.observe(discSection);
  }

  window.wgDiscussionsLang = function (next) {
    lang = next === "zh" ? "zh" : "en";
    if (box._rows) render(box._rows.rows, box._rows.meta);
  };

  fetch(src, { cache: "no-cache" })
    .then(function (r) {
      return r.json();
    })
    .then(function (data) {
      box._rows = { rows: data.rows || [], meta: data };
      render(data.rows || [], data);

      var count = document.querySelector('[data-role="jump-discussions-count"]');
      if (count) count.textContent = data.count || 0;
      var secCount = document.querySelector('[data-role="sec-discussions-count"]');
      if (secCount) secCount.textContent = data.count || 0;
      var paperCount = document.querySelector('[data-role="jump-papers-count"]');
      if (paperCount) paperCount.textContent = window.wgPaperCount || "";

      initJump();
    })
    .catch(function () {
      metaEl.textContent = t().failed;
    });
})();
