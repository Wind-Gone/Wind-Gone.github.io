---
layout: archive
title: "📚 Papers (论文列表)"
permalink: /papers/
author_profile: true
---

A curated, searchable index of papers I maintain for **OLAP**, **AI4DB** and **cutting-edge industry practices**. Synced daily from the source repositories, rendered here so you can search and filter by venue without leaving the site.

这里汇总了我维护的 **OLAP**、**AI4DB** 以及科技巨头**前沿工程实践**论文列表，每天从源仓库自动同步，站内即可按会议筛选、按标题检索，无需跳转 GitHub。

<div class="pp" id="wg-papers" data-src="{{ site.baseurl }}/assets/data/papers.json">
  <div class="pp__bar">
    <div class="pp__tabs" data-role="tabs"></div>
    <div class="pp__controls">
      <input class="pp__search" type="search" data-role="search" placeholder="Search title or alias…" aria-label="Search papers">
      <select class="pp__venue" data-role="venue" aria-label="Filter by venue">
        <option value="">All venues</option>
      </select>
      <select class="pp__venue" data-role="sort" aria-label="Sort papers">
        <option value="readme">README order</option>
        <option value="year">Year ↓</option>
      </select>
      <button type="button" class="pp__toggle" data-role="expand">Expand all</button>
      <button type="button" class="pp__toggle" data-role="collapse">Collapse all</button>
    </div>
  </div>
  <div class="pp__meta" data-role="meta">loading…</div>
  <div class="pp__list" data-role="list"></div>
  <div class="pp__footer" data-role="footer"></div>
</div>
