#!/usr/bin/env python3
"""把三个 awesome-*-paper 仓库以及 DBHammer 讨论班记录解析成站点内的索引。

输出 assets/data/papers.json，由 /papers/ 页面在站内渲染（不跳转 GitHub）。
由 .github/workflows/papers-sync.yml 每天执行一次。

解析规则尽量贴合 README 原貌：
- 保留原文的多级标题结构（## / ### / #### / #####）
- 条目支持 `1. [标题](链接) [会议 年份]` 和 `- [标题](链接) [会议 年份]` 两种写法
- 标题里允许嵌套方括号，例如 `... : [Experiments & Analysis]`
- 没有会议标签的条目不算年份，不猜
"""

import json
import os
import re
import urllib.request
from datetime import datetime, timezone
from urllib.parse import urljoin

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "data", "papers.json")

REPOS = [
    {"key": "olap", "label": "OLAP", "repo": "https://github.com/Wind-Gone/awesome-olap-paper"},
    {"key": "ai4db", "label": "AI4DB", "repo": "https://github.com/Wind-Gone/Ai4DB-Paper"},
    {
        "key": "industry",
        "label": "Industry",
        "repo": "https://github.com/Wind-Gone/awesome-dbgiant-Industry-paper",
    },
    {
        "key": "dbhammer",
        "label": "DBHammer PPT",
        "repo": "https://github.com/DBHammer/PaperDiscussion",
        "kind": "table",
    },
]

HEADING_RE = re.compile(r"^(#{1,6})\s+(.*)$")
ITEM_PREFIX_RE = re.compile(r"^\s*(?:\d+\.|[-*+])\s+(?=\[)")
# 会议标签可能有多种写法：
#   [VLDB 25] / [SOSP 2024] / [VLDB 25 Tutorial] / [SIGMOD 23 Best Paper]
#   [OOPSLA2 2024] / [ESEC/FSE 21] / [[VLDB](url) 25]
VENUE_LINKED_RE = re.compile(
    r"\[\s*\[([^\]]+)\]\([^)]*\)\s*(\d{2,4})\s*\]"
)
VENUE_GENERIC_RE = re.compile(r"\[\s*([^\[\]]{1,100}?)\s*\]")
YEAR_ANY_RE = re.compile(r"\b(20\d{2}|\d{2})\b")
TABLE_LINK_RE = re.compile(r"\[\s*([^\]]+?)\s*\]\(\s*([^)]+?)\s*\)")
DATE_RE = re.compile(r"^\d{4}\.\d{1,2}\.\d{1,2}$")
PPT_BASE = "https://github.com/DBHammer/PaperDiscussion/blob/main/"

SKIP_SECTIONS = {"table of content", "table of contents", "contributing", "acknowledge"}

# 渲染层的会议词表映射：统一别名与会议本身，保留年份不动
VENUE_CANON = {
    "PVLDB": "VLDB",          # PVLDB 是 VLDB 会议论文集，统一为 VLDB
    "VLDB JOURNAL": "VLDBJ",  # 期刊保留独立名称
    "SGIMOD": "SIGMOD",  # 原文拼写错误
    "SIGMOD INDUSTRY": "SIGMOD",
    "SIGMOD INDUSTRIAL": "SIGMOD",
    "SIGMOD RECORD": "SIGMOD",
    "ARXIV": "arXiv",
    "PREPRINT": "arXiv",
    "PREPRINTS": "arXiv",
}

# 去掉 demo / tutorial / industry 等会议后缀，只留会议本身
VENUE_SUFFIX_RE = re.compile(
    r"\s+(?:industry|industrial|demo|demos|tutorial|tutorials|workshop|track|record)$",
    re.IGNORECASE,
)


def normalize_venue(name):
    """词表映射 + 正则去后缀，返回站内统一的会议名。"""
    v = re.sub(r"\s+", " ", (name or "")).strip()
    v = VENUE_SUFFIX_RE.sub("", v).strip()
    canon = VENUE_CANON.get(v.upper())
    if canon:
        return canon
    # 短缩写统一大写（Sigmod → SIGMOD, vldb → VLDB）
    if len(v) <= 12 and re.fullmatch(r"[A-Za-z0-9/&. ]+", v):
        return v.upper()
    return v


TITLE_TAG_RE = re.compile(
    r"\s*\[(?:Experiments & Analysis|Data-Intensive & Data Science Application)\]",
    re.I,
)


def clean_text(text):
    """去掉 **粗体** / `代码` / *斜体* / 专题 tag 等 markdown 标记"""
    t = re.sub(r"\*\*|__|(?<!\w)\*(?!\s)|\*(?!\w)|`", "", text or "")
    t = TITLE_TAG_RE.sub("", t)
    return re.sub(r"\s+", " ", t).strip()


def split_link(text):
    """从 `[标题](链接)` 里拆出标题和链接，标题内的方括号可以嵌套。"""
    if not text.startswith("["):
        return None, text

    depth = 0
    end = -1
    for i, ch in enumerate(text):
        if ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
            if depth == 0:
                end = i
                break
    if end < 0:
        return None, text

    title = text[1:end]
    tail = text[end + 1 :]
    url = ""
    if tail.startswith("("):
        close = tail.find(")")
        if close < 0:
            return None, text
        url = tail[1:close]
        tail = tail[close + 1 :]
    return (title, url), tail


def parse_item(line):
    """返回 (title, url, tail) 或 None"""
    m = ITEM_PREFIX_RE.match(line)
    if not m:
        return None
    body = line[m.end() :]
    parsed, tail = split_link(body)
    if not parsed:
        return None
    title, url = parsed
    title = clean_text(title)
    if not title:
        return None
    return title, url.strip(), tail


def year_of(venues):
    best = 0
    for v in venues:
        m = re.search(r"(\d{2,4})\s*$", v)
        if not m:
            continue
        y = int(m.group(1))
        if y < 100:
            y = 2000 + y if y <= 40 else 1900 + y
        if 1950 <= y <= 2100:
            best = max(best, y)
    return best


def new_node(name, level):
    return {"name": name, "level": level, "items": [], "children": []}


def parse_markdown(md):
    root = new_node("", 0)
    stack = [root]
    in_fence = False
    skip_depth = None

    for raw in md.splitlines():
        line = raw.rstrip()

        if line.startswith("```"):
            in_fence = not in_fence
            continue
        if in_fence:
            continue

        heading = HEADING_RE.match(line)
        if heading:
            level = len(heading.group(1))
            name = clean_text(heading.group(2))

            if skip_depth is not None and level > skip_depth:
                continue
            skip_depth = None

            if level <= 1:
                continue
            if name.lower().strip("*") in SKIP_SECTIONS:
                skip_depth = level
                continue

            node = new_node(name, level)
            while len(stack) > 1 and stack[-1]["level"] >= level:
                stack.pop()
            stack[-1]["children"].append(node)
            stack.append(node)
            continue

        if skip_depth is not None:
            continue

        parsed = parse_item(line)
        if not parsed:
            continue

        title, url, tail = parsed
        if url.startswith("#") or url.startswith("#"):
            continue  # 目录锚点

        venues = []
        year_hint = 0
        linked = list(VENUE_LINKED_RE.finditer(tail))
        for vm in linked:
            venue = normalize_venue(vm.group(1))
            venues.append("%s %s" % (venue, vm.group(2)))

        linked_spans = [m.span() for m in linked]
        for vm in VENUE_GENERIC_RE.finditer(tail):
            if any(a <= vm.start() < b for a, b in linked_spans):
                continue
            content = clean_text(vm.group(1))
            ym = YEAR_ANY_RE.search(content)
            if not ym:
                continue
            year = ym.group(1)
            venue = clean_text(content[: ym.start()]).strip(" ,;:·|-")
            if not venue:
                if not year_hint:
                    year_hint = int(year) + (2000 if len(year) == 2 else 0)
                continue
            venue = re.sub(r"^(the|in|at)\s+", "", venue, flags=re.I)
            venues.append("%s %s" % (normalize_venue(venue), year))

        alias = ""
        for am in re.finditer(r"\(([^()]{1,60})\)", tail):
            cand = clean_text(am.group(1))
            if cand and not cand.lower().startswith("http") and not cand.startswith("//"):
                alias = cand
                break

        stack[-1]["items"].append(
            {
                "title": title,
                "url": url,
                "venues": venues,
                "year": year_of(venues) or year_hint,
                "alias": alias,
            }
        )

    finalize_tree(root)
    tree = [c for c in root["children"] if c["count"] > 0]
    return tree, sum(c["count"] for c in tree)


def finalize_tree(root):
    """统计每个分组的条目数，丢弃空分组。"""

    def finalize(node):
        total = len(node["items"])
        kept = []
        for child in node["children"]:
            if finalize(child):
                kept.append(child)
                total += child["count"]
        node["children"] = kept
        node["count"] = total
        return total

    for child in root["children"]:
        finalize(child)


def parse_table(md):
    """解析 DBHammer/PaperDiscussion 的讨论班表格（时间/题目/会议/年份/链接/宣讲人）。"""
    root = new_node("", 0)
    nodes = {}

    for raw in md.splitlines():
        line = raw.strip()
        if not line.startswith("|"):
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        if len(cells) < 6:
            continue
        date, title, venue, paper_year, links_cell, presenter = cells[:6]
        if not DATE_RE.match(date):
            continue

        title = clean_text(re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", title))
        if not title:
            continue

        links = {}
        for label, url in TABLE_LINK_RE.findall(links_cell):
            label = clean_text(label).lower()
            url = urljoin(PPT_BASE, url.strip())
            if label in ("ppt", "slides", "slide"):
                links.setdefault("ppt", url)
            elif label in ("pdf", "paper"):
                links.setdefault("pdf", url)

        ppt = links.get("ppt")
        if not ppt:
            continue  # 只收录讨论班做过 PPT 的条目

        year = int(date[:4])
        node = nodes.get(year)
        if node is None:
            node = nodes[year] = new_node(str(year), 2)
            root["children"].append(node)

        paper_year = paper_year.strip()
        venues = ["%s %s" % (normalize_venue(venue), paper_year)] if venue else []
        node["items"].append(
            {
                "title": title,
                "url": ppt,
                "venues": venues,
                "year": year,
                "alias": date,
                "links": [{"label": "PDF", "url": links["pdf"]}] if "pdf" in links else [],
                # 宣讲人姓名默认不展示，前端可用 SHOW_PRESENTER 开关恢复
                "presenter": presenter,
            }
        )

    for node in root["children"]:
        node["items"].sort(key=lambda it: it["alias"], reverse=True)

    finalize_tree(root)
    tree = [c for c in root["children"] if c["count"] > 0]
    return tree, sum(c["count"] for c in tree)


def fetch_readme(repo_url):
    """带重试地抓 README（网络抖动时不至于让每天的任务失败）"""
    import time

    slug = "/".join(repo_url.rstrip("/").split("/")[-2:])
    last_err = None
    for attempt in range(3):
        for branch in ("main", "master"):
            url = "https://raw.githubusercontent.com/%s/%s/README.md" % (slug, branch)
            try:
                req = urllib.request.Request(
                    url, headers={"User-Agent": "wind-gone-papers-sync/2.0"}
                )
                with urllib.request.urlopen(req, timeout=30) as resp:
                    return resp.read().decode("utf-8", "replace")
            except Exception as exc:  # noqa: BLE001
                last_err = exc
        if attempt < 2:
            time.sleep(2 + attempt * 2)
    raise RuntimeError("无法获取 %s 的 README: %s" % (slug, last_err))


def main():
    payload = {"generated_at": "", "total": 0, "repos": []}
    total = 0

    for repo in REPOS:
        md = fetch_readme(repo["repo"])
        if repo.get("kind") == "table":
            tree, count = parse_table(md)
        else:
            tree, count = parse_markdown(md)

        venues = {}
        for node in tree:
            stack = [node]
            while stack:
                cur = stack.pop()
                for it in cur["items"]:
                    for v in it["venues"]:
                        venues[v] = venues.get(v, 0) + 1
                stack.extend(cur["children"])

        payload["repos"].append(
            {
                "key": repo["key"],
                "label": repo["label"],
                "repo": repo["repo"],
                "count": count,
                "tree": tree,
                "venues": dict(sorted(venues.items(), key=lambda kv: -kv[1])[:30]),
            }
        )
        total += count
        print(
            "%-9s %4d 条，%d 个一级分组，%d 种会议"
            % (repo["label"], count, len(tree), len(venues))
        )

    venues_all = {}
    years_all = {}
    for repo in payload["repos"]:
        stack = list(repo["tree"])
        while stack:
            node = stack.pop()
            for it in node["items"]:
                for v in it["venues"]:
                    name = re.sub(r"\s*\d{2,4}$", "", v).strip()
                    if name:
                        venues_all[name] = venues_all.get(name, 0) + 1
                if it.get("year"):
                    years_all[str(it["year"])] = years_all.get(str(it["year"]), 0) + 1
            stack.extend(node["children"])

    payload["filters"] = {
        "venues": dict(sorted(venues_all.items(), key=lambda kv: -kv[1])[:10]),
        "years": dict(sorted(years_all.items(), key=lambda kv: -int(kv[0]), reverse=False)[:8]),
    }

    payload["total"] = total
    payload["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))

    print("合计 %d 条，输出 %.1f KB" % (total, os.path.getsize(OUT) / 1024))


if __name__ == "__main__":
    main()
