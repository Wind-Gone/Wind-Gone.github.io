#!/usr/bin/env python3
"""把 DBHammer/PaperDiscussion 的 README 表格解析成站点内的组会分享数据。

输出 assets/data/discussions.json，由 /papers/ 的「组会分享」标签页渲染。
由 .github/workflows/discussions-sync.yml 每周执行一次。
"""

import json
import os
import re
import time
import urllib.request
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch_papers import normalize_venue  # noqa: E402
OUT = os.path.join(ROOT, "assets", "data", "discussions.json")
REPO = "https://github.com/DBHammer/PaperDiscussion"
RAW = "https://raw.githubusercontent.com/DBHammer/PaperDiscussion/main/README.md"

LINK_RE = re.compile(r"\[([^\]]+)\]\(([^)]+)\)")


def fetch_readme():
    for attempt in range(3):
        try:
            req = urllib.request.Request(
                RAW, headers={"User-Agent": "wind-gone-discussions-sync/1.0"}
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                return resp.read().decode("utf-8", "replace")
        except Exception:
            if attempt < 2:
                time.sleep(2 + attempt * 2)
    raise RuntimeError("无法获取 DBHammer/PaperDiscussion 的 README")


def split_row(line):
    cells = [c.strip() for c in line.strip().strip("|").split("|")]
    return cells


def clean(text):
    text = re.sub(r"\*\*|__|`", "", text or "")
    return re.sub(r"\s+", " ", text).strip()


def abs_url(url):
    url = (url or "").strip()
    if not url or url.startswith(("http://", "https://")):
        return url
    return REPO + "/blob/main/" + url.lstrip("./")


def parse_table(md):
    rows = []
    in_table = False

    for raw in md.splitlines():
        line = raw.strip()
        if not line.startswith("|"):
            in_table = False
            continue

        cells = split_row(line)
        if len(cells) < 4:
            continue

        if cells[0] in ("时间", "日期") and "题目" in " ".join(cells):
            in_table = True
            continue
        if not in_table or set(cells[0]) <= set("-: "):
            continue

        date = cells[0].strip()
        title = clean(cells[1])
        venue = normalize_venue(clean(cells[2])) if len(cells) > 2 else ""
        year_text = clean(cells[3]) if len(cells) > 3 else ""

        if not re.match(r"^\d{4}[./-]\d{1,2}[./-]\d{1,2}$", date):
            continue
        if not title:
            continue

        tail = " ".join(cells[4:])
        pdf_url = ppt_url = ""
        for label, url in LINK_RE.findall(tail):
            name = label.upper()
            if "PDF" in name and not pdf_url:
                pdf_url = abs_url(url)
            elif "PPT" in name and not ppt_url:
                ppt_url = abs_url(url)

        m = re.search(r"(20\d{2})", year_text)
        year = int(m.group(1)) if m else 0

        # 与论文列表保持同一格式：两位年份
        venue_full = ("%s %02d" % (venue, year % 100)).strip() if venue and year else venue

        rows.append(
            {
                "date": date.replace("-", "."),
                "title": title,
                "venue": venue,
                "year": year,
                "venues": [venue_full] if venue_full else [],
                "pdf": pdf_url,
                "ppt": ppt_url,
                "presenter": clean(cells[5]) if len(cells) > 5 else "",
            }
        )

    return rows


def main():
    md = fetch_readme()
    rows = parse_table(md)
    rows.sort(key=lambda r: r["date"], reverse=True)

    payload = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "count": len(rows),
        "repo": REPO,
        "rows": rows,
    }

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))

    print("组会分享 %d 场，输出 %.1f KB" % (len(rows), os.path.getsize(OUT) / 1024))
    if rows:
        print("最新:", rows[0]["date"], rows[0]["title"][:70])


if __name__ == "__main__":
    main()
