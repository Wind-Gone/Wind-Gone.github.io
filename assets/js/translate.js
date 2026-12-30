/* ==========================================================================
   Wind-Gone · 一键中英切换
   - 首页：直接复用仓库里已有的 about-cn 页面内容（与人工中文版完全一致）
   - 其它页面：调用 Google Translate 公共接口，并按术语表修正专业词汇
   ========================================================================== */

(function () {
  "use strict";

  var HOME_PATHS = ["/", "/index.html"];
  var CN_PATHS = ["/about-cn/", "/_pages/about-cn/"];
  var SEP = "\n[[[WG-SPLIT]]]\n";
  var CHUNK_SIZE = 450; /* MyMemory 单次请求上限 */

  /* 术语表：翻译后按中文版用词修正 */
  var GLOSSARY = [
    [/\bcardinality estimation\b/gi, "基数预估"],
    [/\bworkload-aware\b/gi, "负载感知"],
    [/\bdatabase kernel\b/gi, "数据库内核"],
    [/\bbenchmarking\b/gi, "评测基准"],
    [/\bagent memory\b/gi, "记忆体"],
    [/\bsemantic query optimization\b/gi, "语义查询优化"],
    [/\bLLM infrastructure\b/gi, "LLM 基建"],
    [/\bEast China Normal University\b/gi, "华东师范大学"],
    [/\bPhD student\b/gi, "博士生"],
    [/\bScholar\b/gi, "Scholar"]
  ];

  var root = null;
  var button = null;
  var original = null; /* { html } 或 { nodes: [{node, text}] } */
  var busy = false;
  var currentLang = "en"; /* 当前显示的语言 */
  var defaultLang = "en"; /* 页面原本的语言 */

  function toast(msg) {
    var el = document.createElement("div");
    el.className = "wg-toast";
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () {
      el.classList.add("is-out");
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 400);
    }, 2600);
  }

  function contentRoot() {
    return document.querySelector(".page__content") || document.querySelector(".archive");
  }

  function normalizedPath() {
    /* GitHub Pages 在 / 与 // 下都能返回首页，统一成单个 / */
    return (location.pathname || "/").replace(/\/+/g, "/");
  }

  function isHome() {
    var path = normalizedPath();
    return path === "/" || HOME_PATHS.indexOf(path) !== -1;
  }

  function isPapers() {
    return /^\/papers(\/|$)/.test(location.pathname);
  }

  function detectDefaultLang() {
    if (isHome()) return "en";
    if (/^\/posts\//.test(normalizedPath()) || /about-cn/.test(normalizedPath())) {
      return "zh";
    }
    var text = root ? root.textContent.slice(0, 4000) : "";
    var cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
    var latin = (text.match(/[A-Za-z]/g) || []).length;
    return cjk > latin ? "zh" : "en";
  }

  function labelFor(lang) {
    /* 和导航栏其它项保持同一个中英对照格式：English (中文) */
    return lang === "zh"
      ? "🌐 Translate (中文翻译)"
      : "🌐 EN Translation (英文翻译)";
  }

  /* ------------------------------------------------ 左侧栏文本中英对照 */

  var SIDEBAR_ZH = {
    "Zirui Hu": "胡梓锐",
    "💁 Zirui Hu": "💁 胡梓锐",
    "👤 Zirui Hu": "💁 胡梓锐",
    "Patience, is, key in life 🏔.": "耐心是生活的关键 🏔",
    "ShangHai,China": "中国 上海",
    "East China Normal University": "华东师范大学",
    Email: "邮箱",
    "Google Scholar": "谷歌学术",
    Follow: "关注",
    LinkedIn: "领英",
    Zhihu: "知乎"
  };

  function setNodeText(el, text) {
    /* 保留 <i> 图标，只替换最后一个文本节点 */
    var node = null;
    for (var i = el.childNodes.length - 1; i >= 0; i--) {
      if (el.childNodes[i].nodeType === 3 && el.childNodes[i].nodeValue.trim()) {
        node = el.childNodes[i];
        break;
      }
    }
    if (node) node.nodeValue = text;
    else el.textContent = text;
  }

  function wgSidebarLang(lang) {
    var targets = document.querySelectorAll(
      ".sidebar .author__name, .sidebar .author__bio, .sidebar .author__desktop, " +
      ".sidebar .author__urls a, .sidebar .author__urls-wrapper .btn, " +
      ".masthead .masthead__menu-item--lg a, .page__title"
    );
    Array.prototype.forEach.call(targets, function (el) {
      var raw = el.textContent.trim();
      if (!el.hasAttribute("data-wg-en")) el.setAttribute("data-wg-en", raw);
      var en = el.getAttribute("data-wg-en");
      var zh = SIDEBAR_ZH[en];
      setNodeText(el, lang === "zh" && zh ? zh : en);
    });
  }

  /* ------------------------------------------------------------ 首页：复用中文版 */

  function fetchOne(path) {
    return fetch(path, { cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, "text/html");
        var cn = doc.querySelector(".page__content");
        if (!cn || !cn.textContent.trim()) throw new Error("no content");
        var bio = doc.querySelector(".sidebar .author__bio");
        return { html: cn.innerHTML, bio: bio ? bio.innerHTML : "" };
      });
  }

  function fetchChineseHTML() {
    /* 有的部署形态下 /about-cn/ 可能是跳转页，按顺序尝试备用地址 */
    return CN_PATHS.reduce(function (chain, path) {
      return chain.catch(function () {
        return fetchOne(path);
      });
    }, Promise.reject(new Error("no candidate")));
  }

  /* ------------------------------------------------------------ 其它页：API 翻译 */

  function collectTextNodes(el) {
    var nodes = [];
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        var p = n.parentNode;
        if (!p || !p.nodeName) return NodeFilter.FILTER_REJECT;
        if (/^(SCRIPT|STYLE|CODE|PRE|SVG)$/.test(p.nodeName)) return NodeFilter.FILTER_REJECT;
        if (p.closest && p.closest("#wg-papers, #wg-visitors, .wg-vmap, #wg-mascot")) {
          return NodeFilter.FILTER_REJECT;
        }
        if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    while (walker.nextNode()) nodes.push(walker.currentNode);
    return nodes;
  }

  function postProcess(text) {
    return GLOSSARY.reduce(function (acc, pair) {
      return acc.replace(pair[0], pair[1]);
    }, text);
  }

  function translateChunk(text, sl, tl) {
    /* MyMemory 有 CORS 头，浏览器可直连；免费额度 5000 字符/天 */
    var pair = encodeURIComponent(sl + "|" + tl);
    var url =
      "https://api.mymemory.translated.net/get?q=" +
      encodeURIComponent(text) +
      "&langpair=" +
      pair;
    return fetch(url)
      .then(function (r) {
        if (!r.ok) throw new Error("translate " + r.status);
        return r.json();
      })
      .then(function (json) {
        if (json.responseStatus && json.responseStatus !== 200) {
          throw new Error("translate status " + json.responseStatus);
        }
        var out = (json.responseData && json.responseData.translatedText) || "";
        if (/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(out)) {
          throw new Error("translation quota");
        }
        return out;
      });
  }

  function translateViaAPI(nodes, sl, tl) {
    var texts = nodes.map(function (n) {
      return n.nodeValue;
    });

    /* 按长度切块，块内用分隔符连接多个文本节点 */
    var groups = [];
    var current = [];
    var size = 0;
    texts.forEach(function (t) {
      if (size + t.length > CHUNK_SIZE && current.length) {
        groups.push(current);
        current = [];
        size = 0;
      }
      current.push(t);
      size += t.length + SEP.length;
    });
    if (current.length) groups.push(current);

    var results = [];
    return groups
      .reduce(function (chain, group) {
        return chain.then(function (acc) {
          return translateChunk(group.join(SEP), sl, tl).then(function (translated) {
            return acc.concat(
              translated.split(SEP).map(function (part) {
                return sl === "en" ? postProcess(part) : part;
              })
            );
          });
        });
      }, Promise.resolve([]))
      .then(function (all) {
        if (all.length !== texts.length) {
          throw new Error("translation length mismatch");
        }
        nodes.forEach(function (node, i) {
          node.nodeValue = all[i];
        });
      });
  }

  /* ---------------------------------------------------------------- 主流程 */

  function restore() {
    if (!original) return;
    if (original.html !== undefined) {
      root.innerHTML = original.html;
      if (original.bio !== null) {
        var bioEl = document.querySelector(".sidebar .author__bio");
        if (bioEl) bioEl.innerHTML = original.bio;
      }
    } else if (original.local) {
      if (window.wgPapersLang) window.wgPapersLang(defaultLang);
    } else {
      original.nodes.forEach(function (item) {
        item.node.nodeValue = item.text;
      });
    }
    original = null;
    currentLang = defaultLang;
    button.innerHTML = labelFor(currentLang === "zh" ? "en" : "zh");
    button.title = currentLang === "zh" ? "Translate to English" : "一键翻译为中文";
    if (window.wgPapersLang) window.wgPapersLang(defaultLang);
    if (window.wgTocLang) window.wgTocLang(defaultLang);
    if (window.wgVisitorsReinit) window.wgVisitorsReinit();
    if (window.wgMascotLang) window.wgMascotLang(currentLang);
    wgSidebarLang(currentLang);
  }

  function translate() {
    if (!root) return;
    busy = true;
    button.innerHTML = "…";
    var targetLang = currentLang === "zh" ? "en" : "zh";
    toast(isHome() || isPapers() ? "正在切换语言…" : "正在翻译，请稍候…");

    if (isHome()) {
      fetchChineseHTML()
        .then(function (result) {
          var bioEl = document.querySelector(".sidebar .author__bio");
          original = {
            html: root.innerHTML,
            bio: bioEl ? bioEl.innerHTML : null
          };
          root.innerHTML = result.html;
          if (bioEl && result.bio) bioEl.innerHTML = result.bio;
          currentLang = "zh";
          if (window.wgTocLang) window.wgTocLang(currentLang);
          if (window.wgVisitorsReinit) window.wgVisitorsReinit();
          if (window.wgMascotLang) window.wgMascotLang(currentLang);
          wgSidebarLang(currentLang);
          button.innerHTML = labelFor("en");
          button.title = "Switch back to English";
          busy = false;
        })
        .catch(function () {
          busy = false;
          button.innerHTML = labelFor(targetLang);
          toast("中文版加载失败，请稍后再试");
        });
      return;
    }

    if (isPapers()) {
      /* 论文页的正文/界面文案都在本地词条里，切换是瞬时的、无需 API */
      original = { local: true };
      currentLang = targetLang;
      if (window.wgPapersLang) window.wgPapersLang(currentLang);
      if (window.wgTocLang) window.wgTocLang(currentLang);
      if (window.wgVisitorsReinit) window.wgVisitorsReinit();
    if (window.wgMascotLang) window.wgMascotLang(currentLang);
    wgSidebarLang(currentLang);
      button.innerHTML = labelFor(currentLang === "zh" ? "en" : "zh");
      button.title =
        currentLang === "zh" ? "Translate to English" : "一键翻译为中文";
      busy = false;
      return;
    }

    var nodes = collectTextNodes(root);
    original = {
      nodes: nodes.map(function (n) {
        return { node: n, text: n.nodeValue };
      })
    };

    translateViaAPI(nodes, currentLang, targetLang)
      .then(function () {
        currentLang = targetLang;
        button.innerHTML = labelFor(currentLang === "zh" ? "en" : "zh");
        button.title =
          currentLang === "zh" ? "Translate to English" : "一键翻译为中文";
        if (window.wgPapersLang) window.wgPapersLang(currentLang);
        if (window.wgTocLang) window.wgTocLang(currentLang);
        if (window.wgVisitorsReinit) window.wgVisitorsReinit();
    if (window.wgMascotLang) window.wgMascotLang(currentLang);
    wgSidebarLang(currentLang);
        busy = false;
      })
      .catch(function () {
        restore();
        busy = false;
        toast("翻译服务暂时不可用，请稍后再试");
      });
  }

  function init() {
    var nav = document.querySelector(".masthead .visible-links");
    if (!nav) return;

    var li = document.createElement("li");
    li.className = "masthead__menu-item persist tail";
    li.id = "wg-translate-item";
    li.innerHTML =
      '<a href="#" id="wg-translate-btn" title="一键翻译为中文">🌐 Translate (中文翻译)</a>';

    var themeToggle = nav.querySelector("#theme-toggle");
    if (themeToggle) nav.insertBefore(li, themeToggle);
    else nav.appendChild(li);

    button = li.querySelector("a");
    root = contentRoot();
    defaultLang = detectDefaultLang();
    currentLang = defaultLang;
    button.innerHTML = labelFor(defaultLang === "zh" ? "en" : "zh");
    button.title = defaultLang === "zh" ? "Translate to English" : "一键翻译为中文";

    button.addEventListener("click", function (e) {
      e.preventDefault();
      if (busy) return;
      if (original) restore();
      else translate();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
