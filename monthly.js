const monthIndexPath = 'content/monthly/index.json';
const materialTopics = new Map([
  ['角色着色', /角色|服装|织物|毛发|衣料/],
  ['场景与植被', /场景|环境|植被|建筑|天空|生长/],
  ['水体与湿润', /水|湿润/],
  ['透明与反射', /透明|折射|反射/],
  ['程序化与纹理', /程序化|纹理|叠层/],
  ['硬表面与磨损', /硬表面|道具|磨损/],
  ['材质特效', /特效|形变|结晶|流动|动态效果/],
]);

function optionList(values) {
  return [...new Set(values)].map(value => `<option>${esc(value)}</option>`).join('');
}

function caseHref(issue, id) {
  return `${monthlyHref(issue)}#case-${encodeURIComponent(id)}`;
}

function cover(issue, eager = false) {
  return `<div class="monthly-cover"><img src="${esc(issue.cover)}" alt="${esc(issue.title)}封面"${eager ? ' fetchpriority="high"' : ' loading="lazy"'}></div>`;
}

function publicLink(link, className = '') {
  return `<a class="${className}" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.label)}</a>`;
}

function renderMonthlyArchive(issues) {
  const topics = optionList(materialTopics.keys());
  app.innerHTML = `
    <section class="intro">
      <h1>材质与渲染月报</h1>
      <p class="intro-copy">从画面出发，回看值得拆解和复现的材质效果。</p>
    </section>
    <section class="monthly-archive" aria-label="月报归档">
      <div class="filters">
        <label class="search-wrap"><span class="sr-only">搜索材质案例</span><input id="monthly-search" type="search" placeholder="搜索效果、作品、作者或软件"></label>
        <label><span class="sr-only">材质主题</span><select id="monthly-topic"><option value="">全部主题</option>${topics}</select></label>
        <label><span class="sr-only">年份</span><select id="monthly-year"><option value="">全部年份</option>${optionList(issues.map(issue => issue.month.slice(0, 4)))}</select></label>
        <label><span class="sr-only">月份</span><select id="monthly-month"><option value="">全部月份</option>${optionList(issues.map(issue => issue.month))}</select></label>
      </div>
      <p class="result-count" id="monthly-count" aria-live="polite"></p>
      <div id="monthly-results"></div>
    </section>`;

  const controls = ['search', 'topic', 'year', 'month'].map(name => document.getElementById('monthly-' + name));
  const count = document.getElementById('monthly-count');
  const results = document.getElementById('monthly-results');
  function filter() {
    const [search, topic, year, month] = controls.map(control => control.value.trim());
    const terms = search.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const selected = issues.filter(issue => (!year || issue.month.startsWith(year)) && (!month || issue.month === month));
    if (terms.length || topic) {
      const rows = selected.flatMap(issue => issue.cases.filter(item => {
        const searchable = [item.title, item.topic, item.metadata, item.summary].join(' ').toLocaleLowerCase();
        return (!topic || materialTopics.get(topic)?.test(item.topic)) && terms.every(term => searchable.includes(term));
      }).map(item => ({ issue, item })));
      count.textContent = `找到 ${rows.length} 个案例`;
      results.className = 'monthly-results';
      results.innerHTML = rows.map(({ issue, item }) => `
        <a class="monthly-result" href="${caseHref(issue, item.id)}">
          ${image({ image: item.image, title: item.title })}
          <div><p class="edition-meta">${esc(issue.month)} · ${esc(item.topic)}</p><h2>${esc(item.title)}</h2><p>${esc(item.metadata)}</p></div>
        </a>`).join('') || '<p class="empty">没有匹配的案例。可以换个关键词或清除筛选。</p>';
      return;
    }
    count.textContent = `共 ${selected.length} 期月报`;
    results.className = 'issue-grid';
    results.innerHTML = selected.map(issue => `
      <a class="issue-card monthly-card" href="${monthlyHref(issue)}">
        ${cover(issue)}
        <h2>${esc(issue.title)}</h2>
        <p>${esc(issueLabel(issue))} · ${issue.count} 个案例</p>
      </a>`).join('') || '<p class="empty">这个时间范围暂无月报。</p>';
  }
  controls.forEach(control => control.addEventListener(control.type === 'search' ? 'input' : 'change', filter));
  filter();
}

function renderCase(item) {
  return `
    <article class="monthly-case" id="case-${esc(item.id)}">
      <div class="case-copy">
        <p class="edition-meta">${esc(item.id)} / ${esc(item.topic)}</p>
        <h3>${esc(item.title)}</h3>
        <p class="case-metadata">${esc(item.metadata)}</p>
        <p>${esc(item.summary)}</p>
        ${item.value ? `<div class="value"><strong>值得试</strong><p>${esc(item.value)}</p></div>` : ''}
        <div class="case-links">${item.sources.map(link => publicLink(link, 'source-link')).join('')}</div>
      </div>
      <div class="case-images">${item.images.map(picture => `
        <figure>
          <a href="${esc(picture.src)}" target="_blank" rel="noopener" aria-label="查看大图">
            <img src="${esc(picture.src)}" alt="${esc(picture.caption || item.title)}" loading="lazy">
          </a>
          <figcaption>${esc(picture.caption)} ${publicLink({ url: picture.source, label: '图源' })}</figcaption>
        </figure>`).join('')}</div>
    </article>`;
}

function reportNotes(title, lines) {
  if (!lines.length) return '';
  return `<section class="monthly-notes"><h2>${title}</h2><ul>${lines.map(line => `<li>${esc(line.text)} ${line.sources.map(link => publicLink(link, 'source-link')).join(' ')}</li>`).join('')}</ul></section>`;
}

function renderMonthly(issue, index) {
  document.title = `${issue.title} | Technical Art Digest`;
  const position = index.findIndex(row => row.month === issue.month);
  const older = index[position + 1];
  const newer = index[position - 1];
  const groups = new Map();
  for (const item of issue.items) {
    if (!groups.has(item.topic)) groups.set(item.topic, []);
    groups.get(item.topic).push(item);
  }
  app.innerHTML = `
    <article class="monthly-page">
      <a class="back-link" href="monthly.html">← 所有月报</a>
      <header class="monthly-hero">
        <div>
          <h1>${esc(issue.title)}</h1>
          <p class="edition-meta">${esc(issueLabel(issue))} · ${issue.items.length} 个案例</p>
          <p>${esc(issue.intro)}</p>
        </div>
        ${cover(issue, true)}
      </header>
      ${issue.recommendations.length ? `
        <section class="monthly-picks">
          <h2>最值得先看</h2>
          <div class="picks-grid">${issue.recommendations.map(pick => `
            <div><h3>${pick.itemId ? `<a href="#case-${esc(pick.itemId)}">${esc(pick.title)}</a>` : esc(pick.title)}</h3><p>${esc(pick.reason)}</p></div>`).join('')}</div>
        </section>` : ''}
      <section class="monthly-gallery" aria-labelledby="gallery-heading">
        <h2 id="gallery-heading">重点效果图集</h2>
        <div class="effect-grid">${issue.items.map(item => `
          <a href="#case-${esc(item.id)}">
            <div class="effect-image"><img src="${esc(item.images[0].src)}" alt="" loading="lazy"></div>
            <span><b>${esc(item.id)}</b>${esc(item.label)}</span>
          </a>`).join('')}</div>
        <details class="print-gallery">
          <summary>查看整版拼图</summary>
          <img src="${esc(issue.gallery)}" alt="${esc(issue.month)} 重点效果拼图" loading="lazy">
        </details>
      </section>
      ${[...groups].map(([topic, items]) => `
        <section class="case-group"><h2>${esc(topic)}</h2>${items.map(renderCase).join('')}</section>`).join('')}
      ${reportNotes('本期可复用的方法', issue.trend)}
      ${reportNotes('来源与选稿说明', issue.audit)}
      <nav class="issue-pagination" aria-label="相邻月报">
        ${older ? `<a href="${monthlyHref(older)}">← ${esc(older.month)}</a>` : '<span></span>'}
        ${newer ? `<a href="${monthlyHref(newer)}">${esc(newer.month)} →</a>` : '<span></span>'}
      </nav>
    </article>`;
  restoreAnchor();
}

loadJson(monthIndexPath).then(async index => {
  const month = new URLSearchParams(location.search).get('m');
  if (!month) {
    renderMonthlyArchive(index);
  } else if (!index.some(issue => issue.month === month)) {
    app.innerHTML = '<div class="not-found"><h1>未找到这期月报</h1><a class="back-link" href="monthly.html">查看所有月报</a></div>';
  } else {
    renderMonthly(await loadJson(`content/monthly/${encodeURIComponent(month)}.json`), index);
  }
}).catch(() => {
  app.innerHTML = '<div class="not-found"><h1>月报暂时无法载入</h1><p>请刷新页面重试。</p></div>';
});
