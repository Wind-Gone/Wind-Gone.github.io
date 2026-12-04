/* ==========================================================================
   Wind-Gone · 全球访客来源地图
   - 归属地：ip.zxinc.org（中文）+ ipwho.is（英文国家名，用于世界地图着色）
   - 存储：ntfy.sh 公共频道（免费 / 无需账号 / CORS 放行 / 消息缓存 12 小时）
   - 渲染：ECharts + 本地世界地图 GeoJSON（assets/data/world.json，零外部依赖）
   仅采集「国家 / 省 / 市」，不保存完整 IP。
   ========================================================================== */

(function () {
  "use strict";

  /* ---------------------------------------------------------------- 配置 */

  var CONFIG = {
    topic: "windgone-visitors-2f8a1c", /* 换掉这里 = 换一个新的统计频道 */
    window: "12h", /* ntfy 免费缓存窗口 */
    publish: true /* 是否上报本次访问 */
  };

  var NTFY = "https://ntfy.sh/";
  var GEO_CN = "https://ip.zxinc.org/api.php?type=json";
  var GEO_EN = "https://ipwho.is/";
  var DEFAULT_MAP_SRC = "/assets/data/world.json";
  var DEFAULT_STATS_SRC = "/assets/data/visits.json";
  var ECHARTS_CDNS = [
    "https://registry.npmmirror.com/echarts/5.5.1/files/dist/echarts.min.js",
    "https://cdn.jsdelivr.net/npm/echarts@5.5.1/dist/echarts.min.js",
    "https://unpkg.com/echarts@5.5.1/dist/echarts.min.js"
  ];

  /* 中文国家名 → 英文（世界地图 feature 名） */
  var CN2EN = {
    中国: "China",
    美国: "United States",
    日本: "Japan",
    韩国: "Korea",
    朝鲜: "Dem. Rep. Korea",
    新加坡: "Singapore",
    英国: "United Kingdom",
    德国: "Germany",
    法国: "France",
    加拿大: "Canada",
    澳大利亚: "Australia",
    新西兰: "New Zealand",
    荷兰: "Netherlands",
    瑞士: "Switzerland",
    瑞典: "Sweden",
    挪威: "Norway",
    丹麦: "Denmark",
    芬兰: "Finland",
    意大利: "Italy",
    西班牙: "Spain",
    葡萄牙: "Portugal",
    爱尔兰: "Ireland",
    奥地利: "Austria",
    比利时: "Belgium",
    波兰: "Poland",
    俄罗斯: "Russia",
    印度: "India",
    巴西: "Brazil",
    墨西哥: "Mexico",
    阿根廷: "Argentina",
    南非: "South Africa",
    越南: "Vietnam",
    泰国: "Thailand",
    马来西亚: "Malaysia",
    印度尼西亚: "Indonesia",
    菲律宾: "Philippines",
    阿联酋: "United Arab Emirates",
    沙特阿拉伯: "Saudi Arabia",
    以色列: "Israel",
    土耳其: "Turkey",
    巴基斯坦: "Pakistan",
    中国香港: "China",
    中国澳门: "China",
    中国台湾: "China",
    香港: "China",
    澳门: "China",
    台湾: "China"
  };

  /* 英文变体 → 世界地图 feature 名 */
  var EN_ALIAS = {
    "south korea": "Korea",
    "republic of korea": "Korea",
    "united states of america": "United States",
    usa: "United States",
    us: "United States",
    uk: "United Kingdom",
    "great britain": "United Kingdom",
    "russian federation": "Russia",
    "viet nam": "Vietnam",
    "hong kong": "China",
    macau: "China",
    macao: "China",
    taiwan: "China",
    "czech republic": "Czech Rep.",
    "czechia": "Czech Rep.",
    "united arab emirates": "United Arab Emirates",
    "saudi arabia": "Saudi Arabia",
    "south africa": "South Africa",
    "new zealand": "New Zealand"
  };

  /* 英文省名 → 中文省名（国家接口失败时的兜底） */
  var EN2CN_PROVINCE = {
    beijing: "北京市",
    tianjin: "天津市",
    shanghai: "上海市",
    chongqing: "重庆市",
    hebei: "河北省",
    shanxi: "山西省",
    liaoning: "辽宁省",
    jilin: "吉林省",
    heilongjiang: "黑龙江省",
    jiangsu: "江苏省",
    zhejiang: "浙江省",
    anhui: "安徽省",
    fujian: "福建省",
    jiangxi: "江西省",
    shandong: "山东省",
    henan: "河南省",
    hubei: "湖北省",
    hunan: "湖南省",
    guangdong: "广东省",
    hainan: "海南省",
    sichuan: "四川省",
    guizhou: "贵州省",
    yunnan: "云南省",
    shaanxi: "陕西省",
    gansu: "甘肃省",
    qinghai: "青海省",
    taiwan: "台湾省",
    "inner mongolia": "内蒙古自治区",
    guangxi: "广西壮族自治区",
    tibet: "西藏自治区",
    xizang: "西藏自治区",
    ningxia: "宁夏回族自治区",
    xinjiang: "新疆维吾尔自治区",
    "hong kong": "香港特别行政区",
    macau: "澳门特别行政区",
    macao: "澳门特别行政区"
  };

  var I18N = {
    en: {
      meta: function (total, countries) {
        return (
          "all time · " +
          formatNumber(total) +
          " visits · " +
          countries +
          " countries / regions"
        );
      },
      empty: "No visitor data yet.",
      loading: "loading…",
      unit: " visits"
    },
    zh: {
      meta: function (total, countries) {
        return (
          "累计 · " +
          formatNumber(total) +
          " 次访问 · " +
          countries +
          " 个国家 / 地区"
        );
      },
      empty: "暂时还没有访客数据。",
      loading: "加载中…",
      unit: " 次"
    }
  };

  /* ---------------------------------------------------------------- 工具 */

  function fetchWithTimeout(url, ms, opts) {
    var controller = new AbortController();
    var timer = setTimeout(function () {
      controller.abort();
    }, ms || 6000);

    var options = opts || {};
    options.signal = controller.signal;

    return fetch(url, options).then(
      function (res) {
        clearTimeout(timer);
        return res;
      },
      function (err) {
        clearTimeout(timer);
        throw err;
      }
    );
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  function loadEcharts() {
    if (window.echarts) return Promise.resolve(window.echarts);

    return ECHARTS_CDNS.reduce(function (chain, url) {
      return chain.catch(function () {
        return loadScript(url);
      });
    }, Promise.reject()).then(function () {
      return window.echarts;
    });
  }

  function normalizeCountry(enName, zhName) {
    var en = String(enName || "").trim();
    if (en) {
      var alias = EN_ALIAS[en.toLowerCase()];
      if (alias) return alias;
    }
    var zh = String(zhName || "").trim();
    if (zh && CN2EN[zh]) return CN2EN[zh];
    return en || zh || "";
  }

  /* "Guangdong Sheng" / "Zhangjiakou Shi" → "Guangdong" / "Zhangjiakou" */
  function cleanEnRegion(name) {
    if (!name) return "";
    return String(name)
      .replace(
        /\s+(Shi|City|Xian|County|Sheng|Province|Zizhiqu|Autonomous Region|Region)$/i,
        ""
      )
      .replace(/\s+/g, " ")
      .trim();
  }

  function normalizeProvinceFromEN(region) {
    if (!region) return "";
    var key = String(region)
      .toLowerCase()
      .replace(/省|市|自治区|特别行政区|壮族|回族|维吾尔|sheng|shi|zizhiqu|province|autonomous region|region/g, "")
      .replace(/[^a-z\s]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return EN2CN_PROVINCE[key] || "";
  }

  /* ------------------------------------------------------------ 归属地 */

  function getCN() {
    return fetchWithTimeout(GEO_CN, 6000)
      .then(function (res) {
        return res.json();
      })
      .then(function (data) {
        var info = (data && data.data) || {};
        /* 该接口可能用 Tab、短横线或空格分隔「国家/省/市」 */
        var parts = String(info.country || info.location || "")
          .split(/[\s\u2013\u2014-]+/)
          .map(function (s) {
            return s.trim();
          })
          .filter(Boolean);
        if (!parts.length) throw new Error("no geo");
        return {
          zh: parts[0] || "",
          province: parts[1] || "",
          city: parts[2] || ""
        };
      })
      .catch(function () {
        return null;
      });
  }

  function getEN() {
    return fetchWithTimeout(GEO_EN, 6000)
      .then(function (res) {
        return res.json();
      })
      .then(function (g) {
        return {
          country: g.country || "",
          code: String(g.country_code || "").toUpperCase(),
          region: g.region || "",
          city: g.city || ""
        };
      })
      .catch(function () {
        return null;
      });
  }

  function getGeo() {
    return Promise.all([getCN(), getEN()]).then(function (res) {
      var cn = res[0];
      var en = res[1];
      if (!cn && !en) return null;

      var zh = (cn && cn.zh) || "";
      var isCN = /中国/.test(zh) || (en && en.code === "CN");

      /* 省市统一用英文（与地图/城市胶囊保持同一语言），
         ipwho.is 拿不到时再退回中文源 */
      return {
        zh: zh,
        en: (en && en.country) || "",
        cc: (en && en.code) || "",
        province: isCN
          ? cleanEnRegion(en && en.region) || (cn && cn.province) || ""
          : "",
        city:
          cleanEnRegion(en && en.city) ||
          (cn && cn.city) ||
          cleanEnRegion(en && en.region) ||
          ""
      };
    });
  }

  /* -------------------------------------------------------------- 上报 */

  function publishHit(geo) {
    if (!CONFIG.publish || !geo) return;

    var country = normalizeCountry(geo.en, geo.zh);
    if (!country) return;

    try {
      if (sessionStorage.getItem("wg_visitor_hit")) return;
      sessionStorage.setItem("wg_visitor_hit", "1");
    } catch (e) {
      /* 隐私模式下 sessionStorage 不可用，照常上报 */
    }

    var payload = JSON.stringify({
      e: country,
      z: geo.zh || "",
      p: geo.province || "",
      c: geo.city || "",
      u: location.pathname
    });

    fetchWithTimeout(NTFY + CONFIG.topic, 8000, {
      method: "POST",
      body: payload,
      keepalive: true
    }).catch(function () {
      /* 静默失败 */
    });
  }

  /* -------------------------------------------------------------- 拉取 */

  /* 仓库里的累计快照（由 GitHub Actions 每小时更新） */
  function loadSnapshot(url) {
    return fetchWithTimeout(url, 8000)
      .then(function (res) {
        return res.json();
      })
      .then(function (data) {
        return {
          total: data.total || 0,
          countries: data.countries || {},
          byCountry: data.by_country || {},
          pages: data.pages || {},
          lastTime: data.last_time || 0
        };
      })
      .catch(function () {
        return {
          total: 0,
          countries: {},
          byCountry: {},
          pages: {},
          lastTime: 0
        };
      });
  }

  /* 快照之后产生的实时访问（ntfy 12 小时窗口内） */
  function loadLive(afterTime) {
    return fetchWithTimeout(
      NTFY + CONFIG.topic + "/json?poll=1&since=" + CONFIG.window,
      8000
    )
      .then(function (res) {
        return res.text();
      })
      .then(function (text) {
        var hits = [];
        text.split("\n").forEach(function (line) {
          line = line.trim();
          if (!line) return;
          try {
            var item = JSON.parse(line);
            if (item.event !== "message" || !item.message) return;
            if (Number(item.time || 0) <= afterTime) return;
            var d = JSON.parse(item.message);
            hits.push({
              e: d.e || "",
              z: d.z || d.n || "",
              p: d.p || "",
              c: d.c || "",
              u: d.u || ""
            });
          } catch (e) {
            /* 忽略脏数据 */
          }
        });
        return hits;
      })
      .catch(function () {
        return [];
      });
  }

  function mergeStats(snapshot, live) {
    var countries = {};
    var byCountry = {};
    var pages = {};
    var total = snapshot.total || 0;

    Object.keys(snapshot.countries).forEach(function (k) {
      countries[k] = snapshot.countries[k];
    });
    Object.keys(snapshot.pages).forEach(function (k) {
      pages[k] = snapshot.pages[k];
    });
    Object.keys(snapshot.byCountry).forEach(function (k) {
      var src = snapshot.byCountry[k] || {};
      byCountry[k] = { total: src.total || 0, cities: {} };
      Object.keys(src.cities || {}).forEach(function (city) {
        byCountry[k].cities[city] = src.cities[city];
      });
    });

    live.forEach(function (h) {
      total += 1;

      var country = normalizeCountry(h.e, h.z) || "Unknown";
      countries[country] = (countries[country] || 0) + 1;
      if (!byCountry[country]) byCountry[country] = { total: 0, cities: {} };
      byCountry[country].total += 1;

      var city = cleanEnRegion(h.c) || cleanEnRegion(h.p);
      if (city) byCountry[country].cities[city] = (byCountry[country].cities[city] || 0) + 1;

      if (h.u) pages[h.u] = (pages[h.u] || 0) + 1;
    });

    return {
      total: total,
      countries: countries,
      byCountry: byCountry,
      pages: pages
    };
  }

  function formatNumber(n) {
    return Number(n || 0).toLocaleString("en-US");
  }

  /* 填充顶部三张数字卡 */
  function fillStats(stats) {
    var card = document.getElementById("wg-visitors");
    if (card) card.classList.remove("is-loading");

    var pv = document.getElementById("wg-stat-pv");
    var regions = document.getElementById("wg-stat-regions");
    var page = document.getElementById("wg-stat-page");

    if (pv) {
      pv.textContent = formatNumber(stats.total);
      pv.setAttribute("title", "累计访问次数（每小时快照 + 实时增量）");
    }
    if (regions) {
      regions.textContent = formatNumber(Object.keys(stats.countries).length);
      regions.setAttribute("title", "累计覆盖的国家 / 地区数");
    }
    if (page) {
      page.textContent = formatNumber(stats.pages[location.pathname] || 0);
      page.setAttribute("title", "本页累计访问次数");
    }
  }

  /* -------------------------------------------------------------- 渲染 */

  function isDark() {
    return document.documentElement.getAttribute("data-theme") === "dark";
  }

  function renderChart(el, stats, mapSrc, t) {
    return Promise.all([
      loadEcharts(),
      fetchWithTimeout(mapSrc, 12000).then(function (res) {
        return res.json();
      })
    ]).then(function (results) {
      var echarts = results[0];
      var geoJson = results[1];

      if (!echarts.getMap("wg-world")) {
        echarts.registerMap("wg-world", geoJson);
      }

      var data = Object.keys(stats.countries).map(function (name) {
        return { name: name, value: stats.countries[name] };
      });

      var max = data.reduce(function (m, d) {
        return Math.max(m, d.value);
      }, 1);

      var dark = isDark();
      var chart = echarts.init(el, null, { renderer: "canvas" });

      chart.setOption({
        backgroundColor: "transparent",
        tooltip: {
          trigger: "item",
          backgroundColor: dark ? "rgba(40,42,46,.95)" : "rgba(255,255,255,.96)",
          borderWidth: 0,
          textStyle: { color: dark ? "#eee" : "#333", fontSize: 12 },
          formatter: function (p) {
            return p.name + "：" + (p.value || 0) + t.unit;
          }
        },
        visualMap: {
          min: 0,
          max: max,
          left: 6,
          bottom: 6,
          itemWidth: 10,
          itemHeight: 50,
          calculable: false,
          text: [max + "", "0"],
          textStyle: {
            color: dark ? "rgba(255,255,255,.55)" : "rgba(0,0,0,.45)",
            fontSize: 10
          },
          inRange: {
            color: dark
              ? ["#2f3b45", "#3d7f92", "#52adc8", "#9b8bff"]
              : ["#eaf3f7", "#a9d8e6", "#52adc8", "#7b68ee"]
          }
        },
        series: [
          {
            type: "map",
            map: "wg-world",
            roam: false,
            zoom: 1.15,
            center: [12, 22],
            label: { show: false },
            itemStyle: {
              areaColor: dark ? "#333a41" : "#f2f6f8",
              borderColor: dark ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.09)",
              borderWidth: 0.5
            },
            emphasis: {
              label: { show: true, fontSize: 10, color: dark ? "#fff" : "#222" },
              itemStyle: { areaColor: "#7b68ee" }
            },
            select: { disabled: true },
            data: data
          }
        ]
      });

      window.addEventListener(
        "resize",
        function () {
          chart.resize();
        },
        { passive: true }
      );

      /* 深浅色切换时重绘配色 */
      if (window.MutationObserver) {
        var observer = new MutationObserver(function () {
          var nowDark = isDark();
          if (nowDark === dark) return;
          observer.disconnect();
          chart.dispose();
          renderChart(el, stats, mapSrc, t);
        });
        observer.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["data-theme"]
        });
      }

      return chart;
    });
  }

  /* 以国家为主粒度，城市作为次要信息挂在国家下面 */
  function renderList(listEl, stats) {
    var countries = Object.keys(stats.byCountry)
      .map(function (name) {
        var slot = stats.byCountry[name] || { total: 0, cities: {} };
        var cities = Object.keys(slot.cities || {})
          .map(function (c) {
            return { name: cleanEnRegion(c) || c, value: slot.cities[c] };
          })
          .sort(function (a, b) {
            return b.value - a.value;
          })
          .slice(0, 6);
        return { name: name, total: slot.total || 0, cities: cities };
      })
      .sort(function (a, b) {
        return b.total - a.total;
      })
      .slice(0, 8);

    listEl.innerHTML = countries
      .map(function (c) {
        var cities = c.cities
          .map(function (x) {
            return x.name + (x.value > 1 ? " ×" + x.value : "");
          })
          .join(" · ");
        return (
          '<li class="wg-vmap__country">' +
          '<span class="wg-vmap__country-name">' +
          c.name +
          "</span>" +
          "<b>" +
          formatNumber(c.total) +
          "</b>" +
          (cities ? '<span class="wg-vmap__cities">' + cities + "</span>" : "") +
          "</li>"
        );
      })
      .join("");
  }

  /* ---------------------------------------------------------------- 主流程 */

  function init() {
    var statsCard = document.getElementById("wg-visitors");
    if (statsCard) statsCard.classList.add("is-loading");

    var box = document.getElementById("wg-visitor-map");
    var lang =
      (box && box.getAttribute("data-lang")) ||
      document.documentElement.lang ||
      "en";
    var t = I18N[lang.indexOf("zh") === 0 ? "zh" : "en"];

    /* 上报：任意页面都记录，每个会话只记一次。
       放到 load + 空闲时段执行，避免和首屏资源抢带宽。 */
    if (CONFIG.publish) {
      var publishWhenIdle = function () {
        var conn = navigator.connection;
        /* 省流量模式或明显弱网时不上报 */
        if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ""))) {
          return;
        }
        getGeo()
          .then(publishHit)
          .catch(function () {});
      };

      var schedule =
        typeof window.requestIdleCallback === "function"
          ? function (cb) {
              window.requestIdleCallback(cb, { timeout: 3000 });
            }
          : function (cb) {
              setTimeout(cb, 1500);
            };

      if (document.readyState === "complete") {
        schedule(publishWhenIdle);
      } else {
        window.addEventListener("load", function () {
          schedule(publishWhenIdle);
        });
      }
    }

    if (!box) return;

    var mapSrc = box.getAttribute("data-map-src") || DEFAULT_MAP_SRC;
    var statsSrc = box.getAttribute("data-stats-src") || DEFAULT_STATS_SRC;
    var metaEl = box.querySelector('[data-role="meta"]');
    var chartEl = box.querySelector('[data-role="chart"]');
    var listEl = box.querySelector('[data-role="list"]');

    if (metaEl) metaEl.textContent = t.loading;

    var started = false;

    function start() {
      if (started) return;
      started = true;

      loadSnapshot(statsSrc)
        .then(function (snapshot) {
          return loadLive(snapshot.lastTime).then(function (live) {
            return mergeStats(snapshot, live);
          });
        })
        .then(function (stats) {
          var countryCount = Object.keys(stats.countries).length;

          fillStats(stats);

          if (metaEl) {
            metaEl.textContent = stats.total
              ? t.meta(stats.total, countryCount)
              : t.empty;
          }

          renderList(listEl, stats);

          if (stats.total && chartEl) {
            renderChart(chartEl, stats, mapSrc, t).catch(function () {
              chartEl.style.display = "none";
            });
          } else if (chartEl) {
            chartEl.style.display = "none";
          }
        })
        .catch(function () {
          if (metaEl) metaEl.textContent = t.empty;
          if (chartEl) chartEl.style.display = "none";
        });
    }

    /* 进入视口后再加载，避免拖慢首屏 */
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              start();
              io.disconnect();
            }
          });
        },
        { rootMargin: "200px" }
      );
      /* 数字卡和地图任意一个进入视口就开始加载 */
      io.observe(box);
      if (statsCard && statsCard !== box) io.observe(statsCard);

      /* 兜底：10 秒后仍未触发就主动取一次，避免骨架一直闪 */
      setTimeout(function () {
        if (!started) start();
      }, 10000);
    } else {
      start();
    }
  }

  /* 一键翻译会替换正文 HTML，这里提供重绑定入口 */
  window.wgVisitorsReinit = function () {
    init();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
