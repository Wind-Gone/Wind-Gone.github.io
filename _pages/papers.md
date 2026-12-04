---
layout: archive
title: "📚 Papers (论文列表)"
permalink: /papers/
author_profile: true
---

<p data-i18n="intro">A curated, searchable index of papers I maintain for <strong>OLAP</strong>, <strong>AI4DB</strong> and <strong>cutting-edge industry practices</strong>. Synced daily from the source repositories, rendered here so you can search and filter by venue without leaving the site.</p>

<nav class="pp-jump" aria-label="Sections">
  <a href="#paper-lists" class="is-active" data-jump="paper-lists"><span data-i18n="jumpPapers">Paper Lists</span><b data-role="jump-papers-count"></b></a>
  <a href="#discussions" data-jump="discussions"><span data-i18n="jumpDiscussions">Group Discussion</span><b data-role="jump-discussions-count"></b></a>
</nav>

<section id="paper-lists" class="pp-section" aria-label="Paper lists">
  <header class="pp-section__head">
    <h2 class="pp-section__title"><span data-i18n="secPapers">Paper Lists (论文列表)</span><small data-role="sec-papers-count"></small></h2>
  </header>
  <div class="pp" id="wg-papers" data-src="{{ site.baseurl }}/assets/data/papers.json">
    <div class="pp__bar">
      <div class="pp__tabs" data-role="tabs"></div>

      <div class="pp__searchbar">
        <div class="pp__field">
          <svg class="pp__search-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M16.5 16.5 21 21"></path></svg>
          <input class="pp__search" type="search" data-role="search" autocomplete="off" placeholder="Search title / venue / year, e.g. VLDB 23, 2025, cardinality" aria-label="Search papers">
          <button class="pp__clear" type="button" data-role="clear" aria-label="Clear search" title="清除">×</button>
        </div>

        <div class="pp__select-wrap">
          <select class="pp__sort" data-role="sort" aria-label="Sort papers">
            <option value="readme">README order</option>
            <option value="year">Year ↓</option>
          </select>
          <svg class="pp__chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4.5 6 8.5 10 4.5"></path></svg>
        </div>

        <div class="pp__segmented">
          <button type="button" class="pp__toggle" data-role="expand">Expand all</button>
          <button type="button" class="pp__toggle" data-role="collapse">Collapse all</button>
        </div>
      </div>

      <div class="pp__chips" data-role="chips"></div>
    </div>
    <div class="pp__meta" data-role="meta">loading…</div>
    <div class="pp__list" data-role="list"></div>
    <div class="pp__footer" data-role="footer"></div>
  </div>
</section>

<section id="discussions" class="pp-section" aria-label="Group discussion">
  <header class="pp-section__head">
    <h2 class="pp-section__title"><span data-i18n="secDiscussions">Group Discussion (组会分享)</span><small data-role="sec-discussions-count"></small></h2>
  </header>
  <div class="pp-disc" id="wg-discussions" data-src="{{ site.baseurl }}/assets/data/discussions.json" data-repo="https://github.com/DBHammer/PaperDiscussion">
    <div class="pp__meta pp-disc__meta" data-role="meta">loading…</div>
    <div class="pp-disc__list" data-role="list"></div>
    <p class="pp-disc__note" data-i18n="discNote">Data from DBHammer Lab's daily group meetings, School of Data Science, DBHammer/PaperDiscussion. Slides are for personal study only; please cite the source if referenced.</p>
  </div>
</section>
