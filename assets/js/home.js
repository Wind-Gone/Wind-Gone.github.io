/* ==========================================================================
   Wind-Gone · 个人主页交互增强
   - 环境光 / 鼠标柔光
   - 顶部阅读进度条
   - 滚动揭示（IntersectionObserver + 错峰延迟）
   - 返回顶部
   ========================================================================== */

(function () {
  "use strict";

  var root = document.documentElement;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  root.classList.add("wg-js");

  /* ---------------------------------------------------------------- 环境光 */

  function buildAmbient() {
    if (reduceMotion) return;
    var wrap = document.createElement("div");
    wrap.id = "wg-ambient";
    wrap.setAttribute("aria-hidden", "true");
    wrap.innerHTML = "<i></i><i></i><i></i>";
    document.body.appendChild(wrap);
  }

  function buildGlow() {
    if (reduceMotion || !finePointer) return;
    var glow = document.createElement("div");
    glow.id = "wg-glow";
    glow.setAttribute("aria-hidden", "true");
    document.body.appendChild(glow);

    var targetX = window.innerWidth / 2;
    var targetY = window.innerHeight / 2;
    var x = targetX;
    var y = targetY;
    var ticking = false;

    function render() {
      x += (targetX - x) * 0.12;
      y += (targetY - y) * 0.12;
      glow.style.transform = "translate3d(" + x + "px," + y + "px,0)";
      if (Math.abs(targetX - x) > 0.5 || Math.abs(targetY - y) > 0.5) {
        requestAnimationFrame(render);
      } else {
        ticking = false;
      }
    }

    window.addEventListener(
      "mousemove",
      function (e) {
        targetX = e.clientX;
        targetY = e.clientY;
        glow.classList.add("is-on");
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(render);
        }
      },
      { passive: true }
    );

    document.addEventListener("mouseleave", function () {
      glow.classList.remove("is-on");
    });
  }

  /* ------------------------------------------------------------ 阅读进度条 */

  function buildProgress() {
    var bar = document.createElement("div");
    bar.id = "wg-progress";
    bar.setAttribute("aria-hidden", "true");
    document.body.appendChild(bar);

    var ticking = false;

    function update() {
      var doc = document.documentElement;
      var scrollable = doc.scrollHeight - window.innerHeight;
      var ratio = scrollable > 0 ? window.pageYOffset / scrollable : 0;
      bar.style.transform = "scaleX(" + Math.min(1, Math.max(0, ratio)) + ")";
      ticking = false;
    }

    window.addEventListener(
      "scroll",
      function () {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(update);
        }
      },
      { passive: true }
    );

    window.addEventListener("resize", update, { passive: true });
    update();
  }

  /* ---------------------------------------------------------------- 返回顶部 */

  function buildBackToTop() {
    var btn = document.createElement("button");
    btn.id = "wg-top";
    btn.type = "button";
    btn.title = "Back to top";
    btn.setAttribute("aria-label", "Back to top");
    btn.innerHTML = "&#8593;";
    document.body.appendChild(btn);

    var ticking = false;

    function update() {
      if (window.pageYOffset > 400) {
        btn.classList.add("is-show");
      } else {
        btn.classList.remove("is-show");
      }
      ticking = false;
    }

    window.addEventListener(
      "scroll",
      function () {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(update);
        }
      },
      { passive: true }
    );

    btn.addEventListener("click", function () {
      /* 交给原生平滑滚动，避免和 CSS scroll-behavior 打架 */
      window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    });

    update();
  }

  /* -------------------------------------------------------------- 滚动揭示 */

  function buildReveal() {
    /* 只对确定的文本类块做揭示，避免把第三方脚本注入的 canvas / iframe
       （如 ClustrMaps 访客地图）一起设为 opacity:0 而看不见 */
    var selectors = [
      ".page__content > p",
      ".page__content > ul",
      ".page__content > ol",
      ".page__content > blockquote",
      ".page__content > h1",
      ".page__content > h2",
      ".page__content > h3",
      ".page__content > h4",
      ".page__content > pre",
      ".page__content > table",
      ".page__content > figure",
      ".page__content > hr",
      ".page__content > .wg-hero",
      ".page__title",
      ".sidebar .author__avatar",
      ".sidebar .author__content",
      ".sidebar .author__urls-wrapper"
    ];

    var nodes = [];
    selectors.forEach(function (sel) {
      Array.prototype.forEach.call(document.querySelectorAll(sel), function (el) {
        if (nodes.indexOf(el) === -1) nodes.push(el);
      });
    });

    if (reduceMotion || !("IntersectionObserver" in window)) {
      nodes.forEach(function (el) {
        el.classList.add("is-in");
      });
      // 仍然挂上 wg-reveal 保持样式一致（此时为可见态）
      nodes.forEach(function (el) {
        el.classList.add("wg-reveal");
      });
      return;
    }

    nodes.forEach(function (el) {
      var parent = el.parentNode;
      var idx = parent ? Array.prototype.indexOf.call(parent.children, el) : 0;
      el.style.setProperty("--wg-delay", (idx % 6) * 60 + "ms");
      el.classList.add("wg-reveal");
    });

    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );

    nodes.forEach(function (el) {
      // 首屏元素直接显示，避免等待回调造成空白
      var rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.9) {
        el.classList.add("is-in");
      } else {
        io.observe(el);
      }
    });
  }

  /* ---------------------------------------------- 页脚高度 → CSS 变量（防遮挡） */

  function syncFooterHeight() {
    var footer = document.querySelector(".page__footer");
    if (!footer) return;
    var h = Math.round(footer.getBoundingClientRect().height);
    if (h > 0) root.style.setProperty("--wg-footer-h", h + "px");
  }

  /* -------------------------------------------------- 顶栏高度 → CSS 变量 */

  function syncMastheadHeight() {
    var masthead = document.querySelector(".masthead");
    if (!masthead) return;
    var h = Math.round(masthead.getBoundingClientRect().height);
    if (h > 0) root.style.setProperty("--wg-masthead-h", h + "px");
  }

  /* ------------------------------------------------------------------ 打字机 */

  function buildTyping() {
    var el = document.querySelector(".wg-typed");
    if (!el) return;

    var text = el.getAttribute("data-text") || el.textContent || "";
    if (reduceMotion) {
      el.classList.add("is-done");
      return;
    }

    el.textContent = "";
    var i = 0;

    (function step() {
      el.textContent = text.slice(0, ++i);
      if (i < text.length) {
        setTimeout(step, 45);
      } else {
        el.classList.add("is-done");
      }
    })();
  }

  /* ---------------------------------------------------------------- 标题锚点 */

  function buildAnchors() {
    Array.prototype.forEach.call(
      document.querySelectorAll(
        ".page__content h1[id], .page__content h2[id], .page__content h3[id]"
      ),
      function (heading) {
        if (heading.querySelector(".wg-anchor")) return;
        var a = document.createElement("a");
        a.className = "wg-anchor";
        a.href = "#" + heading.id;
        a.textContent = "#";
        a.setAttribute("aria-label", "Permalink");
        heading.appendChild(a);
      }
    );
  }

  /* ------------------------------------------------------------ 图片灯箱 */

  function buildLightbox() {
    var imgs = document.querySelectorAll(
      ".page__content img:not([src*='shields.io'])"
    );
    if (!imgs.length) return;

    var box = document.createElement("div");
    box.id = "wg-lightbox";
    box.innerHTML = '<img alt="">';
    document.body.appendChild(box);

    var boxImg = box.querySelector("img");

    function close() {
      box.classList.remove("is-open");
    }

    Array.prototype.forEach.call(imgs, function (img) {
      if (img.closest && img.closest("a")) return; /* 链接里的图片不劫持 */
      img.style.cursor = "zoom-in";
      img.addEventListener("click", function () {
        boxImg.src = img.getAttribute("src") || "";
        boxImg.alt = img.getAttribute("alt") || "";
        box.classList.add("is-open");
      });
    });

    box.addEventListener("click", close);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") close();
    });
  }

  /* ------------------------------------------------------------ 底部固定页脚 */

  function buildStickyFooter() {
    var footer = document.querySelector(".page__footer");
    if (!footer) return;

    function update() {
      var doc = document.documentElement;
      var threshold = Math.min(700, window.innerHeight * 0.95);
      var nearBottom =
        window.scrollY + window.innerHeight >= doc.scrollHeight - threshold;
      footer.classList.toggle("is-visible", nearBottom);
    }

    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update, { passive: true });
    window.addEventListener("load", update);
    update();
  }

  /* ------------------------------------------------------------ 页内悬浮目录 */

  function buildToc() {
    var path = location.pathname;
    var isHome = path === "/" || path === "/index.html" || /about-cn/.test(path);
    var isPapers = /^\/papers(\/|$)/.test(path);
    var isArchive = /^\/(year-archive|posts|tags|categories)(\/|$)/.test(path);
    if (!isHome && !isPapers && !isArchive) return;

    var toc = document.createElement("nav");
    toc.id = "wg-toc";
    toc.setAttribute("aria-label", "Section navigation");

    var CAT_ZH = {
      "Architecture Design": "架构设计",
      "Cloud Database": "云数据库",
      "HTAP Database": "HTAP 数据库",
      "Agentic Database": "智能体数据库",
      "Distributed Database": "分布式数据库",
      Query: "查询",
      "Query Optimization": "查询优化",
      "Query Execution": "查询执行",
      "Query Schedule": "查询调度",
      Storage: "存储",
      "Database Kernel": "数据库内核",
      Testing: "测试",
      Benchmarking: "评测基准",
      "Data Management": "数据管理",
      "Related Paper Lists": "相关论文列表",
      "Learning-based Query Optimization": "基于学习的查询优化",
      "Semantic Query Optimization": "语义查询优化",
      "Learned Storage and Index": "学习式存储与索引",
      "Tuning and Configuration": "调优与配置",
      "Database System Safety": "数据库系统安全",
      "LLM Infrastructure": "LLM 基础设施",
      Google: "谷歌",
      Amazon: "亚马逊",
      Tencent: "腾讯",
      Alibaba: "阿里巴巴",
      Oracle: "甲骨文",
      Bytedance: "字节跳动",
      Huawei: "华为",
      Microsoft: "微软",
      Intel: "英特尔"
    };

    var tocLang = document.documentElement.lang.indexOf("zh") === 0 ? "zh" : "en";

    var heading = document.createElement("div");
    heading.className = "wg-toc__title";

    var titleText = document.createElement("span");
    heading.appendChild(titleText);

    var collapse = document.createElement("button");
    collapse.type = "button";
    collapse.className = "wg-toc__toggle";
    collapse.setAttribute("aria-label", "Hide sidebar");
    collapse.title = "隐藏目录";
    collapse.textContent = "−";
    heading.appendChild(collapse);
    toc.appendChild(heading);

    function tocTitle() {
      var zh = tocLang === "zh";
      if (isPapers) return zh ? "分类" : "Sections";
      if (isArchive) return zh ? "文章" : "Posts";
      return zh ? "目录" : "Contents";
    }
    titleText.textContent = tocTitle();

    var list = document.createElement("ul");
    toc.appendChild(list);
    document.body.appendChild(toc);
    if (isPapers || isArchive) document.body.classList.add("wg-toc-narrow");

    var reopen = document.createElement("button");
    reopen.type = "button";
    reopen.id = "wg-toc-reopen";
    reopen.textContent = "目录";
    reopen.title = "显示目录";
    document.body.appendChild(reopen);

    function applyTocState(hidden) {
      toc.classList.toggle("is-hidden", hidden);
      reopen.classList.toggle("is-visible", hidden);
      document.body.classList.toggle("has-wg-toc", !hidden);
      try {
        localStorage.setItem("wg_toc_hidden", hidden ? "1" : "0");
      } catch (e) {}
    }

    var hidden = false;
    try {
      hidden = localStorage.getItem("wg_toc_hidden") === "1";
    } catch (e) {}
    applyTocState(hidden);

    collapse.addEventListener("click", function () {
      applyTocState(true);
    });
    reopen.addEventListener("click", function () {
      applyTocState(false);
    });

    var headings = [];
    var links = [];

    function makeId(el, prefix, i) {
      if (!el.id) el.id = prefix + "-" + i;
      return el.id;
    }

    function collect() {
      if (isHome) {
        var content = document.querySelector(".page__content");
        if (!content) return [];
        return Array.prototype.slice.call(
          content.querySelectorAll("h1[id], h2[id]")
        );
      }

      if (isPapers) {
        var out = [];
        var data = window.wgPapersData;
        var zh = tocLang === "zh";

        out.push({
          el: document.getElementById("paper-lists"),
          label: zh ? "论文列表" : "Paper Lists",
          level: 0
        });

        if (data && data.repos) {
          var active = null;
          data.repos.forEach(function (r) {
            if (r.key === (window.wgPapersActive || data.repos[0].key)) active = r;
          });
          if (!active) active = data.repos[0];

          var nodeSeq = 1;
          (function walk(nodes, depth) {
            nodes.forEach(function (n) {
              var el = document.getElementById("pp-sec-" + nodeSeq++);
              out.push({
                el: el,
                label: zh ? CAT_ZH[n.name] || n.name : n.name,
                level: depth + 2
              });
              if (n.children && n.children.length) walk(n.children, depth + 1);
            });
          })(active.tree, 0);
        }

        out.push({
          el: document.getElementById("discussions"),
          label: zh ? "组会分享" : "Group Discussion",
          level: 0
        });
        return out.slice(0, 90);
      }

      /* 归档页：年份 + 文章标题 */
      var res = [];
      var years = document.querySelectorAll(".archive__subtitle[id]");
      Array.prototype.forEach.call(years, function (el) {
        res.push(el);
      });
      var posts = document.querySelectorAll(".archive .archive__item-title a");
      Array.prototype.forEach.call(posts, function (a, i) {
        var h = a.closest("h2, h3") || a.parentNode;
        makeId(h, "toc-post", i);
        res.push(h);
      });
      return res.slice(0, 45);
    }

    function rebuild() {
      headings = collect();
      if (!headings.length) return;

      links = [];
      list.innerHTML = "";
      headings.forEach(function (h, i) {
        var isObj = h && h.label !== undefined;
        var el = isObj ? h.el : h;
        var text = el ? (el.textContent || "").replace("#", "").trim() : "";
        var label = isObj
          ? h.label
          : text.replace(/^[^\s]+\s*/, "") || text;
        if (!isObj && el && el.classList.contains("archive__subtitle")) label = text;

        var li = document.createElement("li");
        var lv = isObj ? h.level || 0 : 0;
        if (lv > 0) li.className = "wg-toc__sub wg-toc__lv" + Math.min(lv, 3);
        if (!isObj && el && el.classList.contains("archive__subtitle")) li.className = "wg-toc__group";

        var a = document.createElement("a");
        a.href = "#" + (el ? el.id || "" : "");
        a.textContent = label;
        if (isObj && h.action) {
          a.href = "#paper-lists";
          a.addEventListener("click", function (e) {
            e.preventDefault();
            h.action();
          });
        }
        li.appendChild(a);
        list.appendChild(li);
        links.push({ el: a, target: el });
      });
      update();
    }

    function update() {
      if (!headings.length) return;
      var css = getComputedStyle(root);
      var masthead = parseFloat(css.getPropertyValue("--wg-masthead-h") || 60);
      var mark = window.scrollY + masthead + 44;
      var active = 0;
      headings.forEach(function (h, i) {
        var el = h && h.label !== undefined ? h.el : h;
        if (!el) return;
        if (el.getBoundingClientRect().top + window.scrollY <= mark) active = i;
      });
      links.forEach(function (item, i) {
        item.el.classList.toggle("is-active", i === active);
      });
    }

    window.wgTocLang = function (lang) {
      tocLang = lang === "zh" ? "zh" : "en";
      titleText.textContent = tocTitle();
      rebuild();
    };

    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update, { passive: true });
    window.addEventListener("load", rebuild);

    rebuild();
    /* 论文列表由 papers.js 异步渲染，完成后再刷新目录 */
    setTimeout(rebuild, 1500);
    var host = document.getElementById("wg-papers");
    if (host && window.MutationObserver) {
      var mo = new MutationObserver(function () {
        clearTimeout(toc._timer);
        toc._timer = setTimeout(rebuild, 250);
      });
      mo.observe(host, { childList: true, subtree: true });
    }
  }

  /* ---------------------------------------------------------------- 动画小人 */

  var MASCOT_TIPS = {
    en: [
      "Hi there 👋",
      "Patience is key in life 🏔",
      "Reading progress is up top →",
      "Dark mode is up there ☾",
      "Database kernel / Benchmarking / LLM infra 🚀"
    ],
    zh: [
      "你好呀 👋",
      "耐心是生活的关键 🏔",
      "顶部有阅读进度条 →",
      "右上角可以切换深色模式 ☾",
      "数据库内核 / 评测 / LLM 基建 🚀"
    ]
  };
  var mascotLang = document.documentElement.lang.indexOf("zh") === 0 ? "zh" : "en";
  var mascotBubble = null;
  var mascotTipIndex = 0;

  window.wgMascotLang = function (lang) {
    mascotLang = lang === "zh" ? "zh" : "en";
    if (mascotBubble) {
      mascotBubble.textContent = MASCOT_TIPS[mascotLang][mascotTipIndex];
    }
  };

  function buildMascot() {
    var wrap = document.createElement("div");
    wrap.id = "wg-mascot";
    wrap.title = "Say hi 👋";
    wrap.innerHTML =
      '<div class="wg-mascot__bubble">Hi there 👋</div>' +
      '<svg viewBox="0 0 64 64" aria-hidden="true">' +
      '<defs><linearGradient id="wg-mascot-grad" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="#7ad7ef"/><stop offset="100%" stop-color="#8b7bf0"/>' +
      "</linearGradient></defs>" +
      '<rect class="wg-arm wg-arm--l" x="9" y="33" width="6.5" height="13" rx="3.2" fill="#6fc3dd"/>' +
      '<rect class="wg-arm wg-arm--r" x="48.5" y="33" width="6.5" height="13" rx="3.2" fill="#6fc3dd"/>' +
      '<circle cx="32" cy="32" r="22" fill="url(#wg-mascot-grad)"/>' +
      '<circle cx="17" cy="37" r="3.2" fill="#ffffff" opacity="0.35"/>' +
      '<circle cx="47" cy="37" r="3.2" fill="#ffffff" opacity="0.35"/>' +
      '<circle cx="25" cy="29" r="6" fill="#ffffff"/>' +
      '<circle cx="39" cy="29" r="6" fill="#ffffff"/>' +
      '<circle class="wg-pupil" cx="25" cy="29" r="2.7" fill="#2b3240"/>' +
      '<circle class="wg-pupil" cx="39" cy="29" r="2.7" fill="#2b3240"/>' +
      '<path d="M26.5 38.5q5.5 5 11 0" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/>' +
      "</svg>";

    document.body.appendChild(wrap);

    var bubble = wrap.querySelector(".wg-mascot__bubble");
    var pupils = wrap.querySelectorAll(".wg-pupil");
    var talkTimer = null;
    mascotBubble = bubble;

    /* 眼睛跟随鼠标 */
    if (finePointer && !reduceMotion) {
      window.addEventListener(
        "mousemove",
        function (e) {
          var rect = wrap.getBoundingClientRect();
          var dx = e.clientX - (rect.left + rect.width / 2);
          var dy = e.clientY - (rect.top + rect.height / 2);
          var dist = Math.sqrt(dx * dx + dy * dy) || 1;
          var k = Math.min(1, dist / 320);
          var px = ((dx / dist) * 2.6 * k).toFixed(2);
          var py = ((dy / dist) * 2.6 * k).toFixed(2);
          for (var i = 0; i < pupils.length; i++) {
            pupils[i].setAttribute("transform", "translate(" + px + "," + py + ")");
          }
        },
        { passive: true }
      );
    }

    function say(text) {
      bubble.textContent = text;
      wrap.classList.add("is-talk");
      clearTimeout(talkTimer);
      talkTimer = setTimeout(function () {
        wrap.classList.remove("is-talk");
      }, 2600);
    }

    wrap.addEventListener("click", function () {
      wrap.classList.remove("is-jump");
      void wrap.offsetWidth; /* 重排以重启动画 */
      wrap.classList.add("is-jump");
      mascotTipIndex = (mascotTipIndex + 1) % MASCOT_TIPS[mascotLang].length;
      say(MASCOT_TIPS[mascotLang][mascotTipIndex]);
    });

    wrap.addEventListener("animationend", function (e) {
      if (e.animationName === "wg-jump") wrap.classList.remove("is-jump");
    });
  }

  /* ------------------------------------------------------- 图片型链接去下划线 */

  function markImageLinks() {
    Array.prototype.forEach.call(
      document.querySelectorAll(".page__content a"),
      function (a) {
        if (a.querySelector("img, svg")) a.classList.add("wg-plain");
      }
    );
  }

  /* ---------------------------------------------------------- 导航当前页 */

  function markCurrentNav() {
    var path = (location.pathname || "/").replace(/\/+$/, "") || "/";
    var links = document.querySelectorAll(".masthead__menu-item a");
    Array.prototype.forEach.call(links, function (a) {
      var href = (a.getAttribute("href") || "").replace(/\/+$/, "") || "/";
      if (!href || href === "#") return;
      if (href === path) a.classList.add("is-current");
    });
  }

  /* ------------------------------------------- 图片懒加载（首屏内保持立即加载） */

  function lazyImages() {
    Array.prototype.forEach.call(document.images, function (img) {
      if (img.getAttribute("loading")) return;
      var rect = img.getBoundingClientRect();
      /* 视口下方 400px 以外的图片延迟加载 */
      if (rect.top > window.innerHeight + 400) {
        img.setAttribute("loading", "lazy");
      }
      img.setAttribute("decoding", "async");
    });
  }

  function init() {
    syncMastheadHeight();
    markCurrentNav();
    lazyImages();
    buildAmbient();
    buildGlow();
    buildProgress();
    buildBackToTop();
    markImageLinks();
    buildTyping();
    buildAnchors();
    buildLightbox();
    buildStickyFooter();
    buildToc();
    buildMascot();
    buildReveal();
  }

  function syncChromeHeights() {
    syncMastheadHeight();
    syncFooterHeight();
  }

  window.addEventListener("resize", syncChromeHeights, { passive: true });
  window.addEventListener("load", syncChromeHeights);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(syncChromeHeights);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
