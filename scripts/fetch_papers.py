#!/usr/bin/env python3
"""把三个 awesome-*-paper 仓库的 README 解析成站点内的论文索引。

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
]

HEADING_RE = re.compile(r"^(#{1,6})\s+(.*)$")
ITEM_PREFIX_RE = re.compile(r"^\s*(?:\d+\.|[-*+])\s+(?=\[)")
VENUE_RE = re.compile(r"\[\s*([A-Za-z][A-Za-z&.\s]*?)\s*'?(\d{2,4})\s*\]")
CODE_RE = re.compile(r"(https?://github\.com/[^\s)\]]+)")

SKIP_SECTIONS = {"table of content", "table of contents", "contributing", "acknowledge"}


def clean_text(text):
    """去掉 **粗体** / `代码` / *斜体* 等 markdown 标记"""
    t = re.sub(r"\*\*|__|(?<!\w)\*(?!\s)|\*(?!\w)|`", "", text or "")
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
        for vm in VENUE_RE.finditer(tail):
            venue = re.sub(r"\s+", " ", vm.group(1)).strip()
            venues.append("%s %s" % (venue, vm.group(2)))

        alias = ""
        for am in re.finditer(r"\(([^()]{1,60})\)", tail):
            cand = clean_text(am.group(1))
            if cand and not cand.lower().startswith("http") and not cand.startswith("//"):
                alias = cand
                break

        code = ""
        cm = CODE_RE.search(tail)
        if cm:
            code = cm.group(1).rstrip(".,")

        stack[-1]["items"].append(
            {
                "title": title,
                "url": url,
                "venues": venues,
                "year": year_of(venues),
                "alias": alias,
                "code": code,
            }
        )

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

    payload["total"] = total
    payload["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))

    print("合计 %d 条，输出 %.1f KB" % (total, os.path.getsize(OUT) / 1024))


if __name__ == "__main__":
    main()
