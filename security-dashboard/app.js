const $ = id => document.getElementById(id);
const FEEDS = [
  ['The Hacker News', 'https://feeds.feedburner.com/TheHackersNews'],
  ['BleepingComputer', 'https://www.bleepingcomputer.com/feed/'],
  ['Krebs on Security', 'https://krebsonsecurity.com/feed/'],
  ['SecurityWeek', 'https://feeds.feedburner.com/securityweek']
];
const KEYWORDS = /CVE-\d{4}-\d+|ransomware|0-?day|exploit|vulnerab|malware|breach|phishing|patch|botnet|\bAPT\b|infosec|backdoor|supply.?chain/i;
let kevAll = [], newsAll = [];

const ago = d => {
  const s = (Date.now() - new Date(d)) / 1000;
  if (isNaN(s)) return '';
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + 'm ago';
  if (s < 86400) return Math.round(s / 3600) + 'h ago';
  return Math.round(s / 86400) + 'd ago';
};
const strip = html => new DOMParser().parseFromString(html || '', 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
const clip = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function badge(text, color) { return el('span', 'badge ' + (color || ''), text); }
function link(text, href) {
  const a = el('a', '', text);
  a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
  return a;
}
function fail(listId, msg) {
  const ul = $(listId); ul.replaceChildren();
  ul.appendChild(el('li', 'muted err', msg));
}
async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

// ---- CISA KEV ----
async function loadKEV() {
  try {
    const d = await getJSON('https://raw.githubusercontent.com/cisagov/kev-data/develop/known_exploited_vulnerabilities.json');
    kevAll = d.vulnerabilities.sort((a, b) => b.dateAdded.localeCompare(a.dateAdded));
    $('s-kev').textContent = kevAll.length.toLocaleString();
    const weekAgo = Date.now() - 7 * 864e5;
    $('s-week').textContent = kevAll.filter(v => new Date(v.dateAdded) >= weekAgo).length;
    $('s-ransom').textContent = kevAll.filter(v => v.knownRansomwareCampaignUse === 'Known').length;
    renderKEV();
  } catch (e) { fail('kev', 'Could not load CISA KEV (' + e.message + ').'); }
}
function renderKEV() {
  const q = $('kev-search').value.trim().toLowerCase();
  const rows = kevAll.filter(v => !q ||
    (v.cveID + ' ' + v.vendorProject + ' ' + v.product + ' ' + v.vulnerabilityName).toLowerCase().includes(q)).slice(0, 30);
  const ul = $('kev'); ul.replaceChildren();
  if (!rows.length) { ul.appendChild(el('li', 'muted', 'No matches.')); return; }
  for (const v of rows) {
    const li = el('li');
    li.appendChild(link(`${v.cveID} · ${v.vendorProject} ${v.product}`, 'https://nvd.nist.gov/vuln/detail/' + v.cveID));
    li.appendChild(el('p', 'desc', clip(v.shortDescription, 220)));
    const m = el('div', 'meta');
    m.appendChild(document.createTextNode('Added ' + v.dateAdded));
    m.appendChild(document.createTextNode('· Fix by ' + v.dueDate));
    if (v.knownRansomwareCampaignUse === 'Known') m.appendChild(badge('Ransomware', 'red'));
    li.appendChild(m);
    ul.appendChild(li);
  }
}

// ---- News via RSS ----
async function loadNews() {
  const results = await Promise.allSettled(FEEDS.map(async ([name, url]) => {
    const d = await getJSON('https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(url));
    if (d.status !== 'ok') throw new Error(d.message || 'feed error');
    return d.items.map(i => ({
      src: name, title: i.title, link: i.link,
      date: new Date(String(i.pubDate).replace(' ', 'T') + 'Z'),
      desc: clip(strip(i.description), 180)
    }));
  }));
  newsAll = results.flatMap(r => r.status === 'fulfilled' ? r.value : [])
    .sort((a, b) => b.date - a.date);
  const sel = $('news-src'), cur = sel.value;
  sel.replaceChildren(new Option('All sources', ''));
  FEEDS.forEach(([n], i) => { if (results[i].status === 'fulfilled') sel.add(new Option(n, n)); });
  sel.value = cur;
  $('s-news').textContent = newsAll.length;
  if (!newsAll.length) return fail('news', 'Could not load news feeds (rss2json may be rate-limiting). Try again in a minute.');
  renderNews();
}
function renderNews() {
  const f = $('news-src').value;
  const ul = $('news'); ul.replaceChildren();
  for (const n of newsAll.filter(n => !f || n.src === f).slice(0, 25)) {
    const li = el('li');
    li.appendChild(link(n.title, n.link));
    if (n.desc) li.appendChild(el('p', 'desc', n.desc));
    const m = el('div', 'meta');
    m.appendChild(badge(n.src, 'purple'));
    m.appendChild(document.createTextNode(ago(n.date)));
    li.appendChild(m);
    ul.appendChild(li);
  }
}

// ---- NVD critical CVEs ----
async function loadNVD() {
  try {
    const iso = d => d.toISOString().replace(/\.\d+Z$/, '.000');
    const end = new Date(), start = new Date(Date.now() - 3 * 864e5);
    const url = 'https://services.nvd.nist.gov/rest/json/cves/2.0?cvssV3Severity=CRITICAL&resultsPerPage=40' +
      `&pubStartDate=${iso(start)}&pubEndDate=${iso(end)}`;
    const d = await getJSON(url);
    const items = d.vulnerabilities.map(v => v.cve).sort((a, b) => b.published.localeCompare(a.published)).slice(0, 25);
    const ul = $('nvd'); ul.replaceChildren();
    if (!items.length) { ul.appendChild(el('li', 'muted', 'No critical CVEs published in this window.')); return; }
    for (const c of items) {
      const m31 = (c.metrics.cvssMetricV31 || c.metrics.cvssMetricV30 || [])[0];
      const desc = (c.descriptions.find(x => x.lang === 'en') || {}).value || '';
      const li = el('li');
      li.appendChild(link(c.id, 'https://nvd.nist.gov/vuln/detail/' + c.id));
      li.appendChild(el('p', 'desc', clip(desc, 200)));
      const m = el('div', 'meta');
      if (m31) m.appendChild(badge('CVSS ' + m31.cvssData.baseScore, 'red'));
      m.appendChild(document.createTextNode(ago(c.published)));
      li.appendChild(m);
      ul.appendChild(li);
    }
  } catch (e) { fail('nvd', 'Could not load NVD (' + e.message + '). It rate-limits anonymous requests; retry shortly.'); }
}

// ---- infosec.exchange ----
let mastoAll = [];
async function loadMasto() {
  try {
    const d = await getJSON('https://infosec.exchange/api/v1/timelines/public?local=true&limit=40');
    mastoAll = d.map(p => ({ text: strip(p.content), url: p.url, who: p.account.acct, date: p.created_at, cw: p.spoiler_text }))
      .filter(p => p.text);
    renderMasto();
  } catch (e) { fail('masto', 'Could not load infosec.exchange (' + e.message + ').'); }
}
function renderMasto() {
  const only = $('masto-filter').checked;
  const rows = mastoAll.filter(p => !only || KEYWORDS.test(p.text)).slice(0, 20);
  const ul = $('masto'); ul.replaceChildren();
  if (!rows.length) { ul.appendChild(el('li', 'muted', 'No matching posts right now. Untick the filter to see everything.')); return; }
  for (const p of rows) {
    const li = el('li');
    li.appendChild(el('p', 'desc', clip(p.text, 260)));
    const m = el('div', 'meta');
    m.appendChild(link('@' + p.who, p.url));
    m.appendChild(document.createTextNode(ago(p.date)));
    li.appendChild(m);
    ul.appendChild(li);
  }
}

// ---- Hacker News ----
async function loadHN() {
  try {
    const q = encodeURIComponent('security');
    const opt = encodeURIComponent('vulnerability ransomware malware breach exploit CVE zero-day');
    const d = await getJSON(`https://hn.algolia.com/api/v1/search_by_date?query=${q}&optionalWords=${opt}&tags=story&numericFilters=points%3E10&hitsPerPage=20`);
    const ul = $('hn'); ul.replaceChildren();
    if (!d.hits.length) { ul.appendChild(el('li', 'muted', 'Nothing right now.')); return; }
    for (const h of d.hits) {
      if (!h.title) continue;
      const li = el('li');
      li.appendChild(link(h.title, h.url || 'https://news.ycombinator.com/item?id=' + h.objectID));
      const m = el('div', 'meta');
      m.appendChild(badge(h.points + ' pts', 'orange'));
      m.appendChild(link(h.num_comments + ' comments', 'https://news.ycombinator.com/item?id=' + h.objectID));
      m.appendChild(document.createTextNode(ago(h.created_at)));
      li.appendChild(m);
      ul.appendChild(li);
    }
  } catch (e) { fail('hn', 'Could not load Hacker News (' + e.message + ').'); }
}

async function loadAll() {
  const b = $('refresh'); b.disabled = true;
  await Promise.allSettled([loadKEV(), loadNews(), loadNVD(), loadMasto(), loadHN()]);
  $('updated').textContent = 'Last updated ' + new Date().toLocaleTimeString();
  b.disabled = false;
}
$('refresh').addEventListener('click', loadAll);
$('kev-search').addEventListener('input', renderKEV);
$('news-src').addEventListener('change', renderNews);
$('masto-filter').addEventListener('change', renderMasto);
loadAll();
setInterval(loadAll, 10 * 60 * 1000);
