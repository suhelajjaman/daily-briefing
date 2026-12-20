const now = new Date();
const h = now.getHours();
document.getElementById('greeting').textContent =
  h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
document.getElementById('date').textContent = now.toLocaleDateString(undefined, {
  weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
});

// Tasks
const boxes = document.querySelectorAll('#tasks input');
const saved = JSON.parse(localStorage.getItem('tasks') || '[]');
function update() {
  const done = [...boxes].filter(b => b.checked).length;
  document.getElementById('count').textContent = `(${done}/${boxes.length})`;
  boxes.forEach(b => b.closest('li').classList.toggle('done', b.checked));
  localStorage.setItem('tasks', JSON.stringify([...boxes].map(b => b.checked)));
}
boxes.forEach((b, i) => { b.checked = !!saved[i]; b.addEventListener('change', update); });
update();

// Quotes
const quotes = [
  '“The secret of getting ahead is getting started.” — Mark Twain',
  '“Well done is better than well said.” — Benjamin Franklin',
  '“What you do today can improve all your tomorrows.” — Ralph Marston',
  '“Simplicity is the ultimate sophistication.” — Leonardo da Vinci'
];
const q = document.getElementById('quote');
let qi = now.getDate() % quotes.length;
const showQuote = () => { q.textContent = quotes[qi]; };
showQuote();
document.getElementById('newQuote').addEventListener('click', () => { qi = (qi + 1) % quotes.length; showQuote(); });

// Theme
const root = document.documentElement;
root.dataset.theme = localStorage.getItem('theme') || 'light';
document.getElementById('theme').addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('theme', root.dataset.theme);
});

// ---------- Live data ----------
const WMO = {0:'Clear sky',1:'Mostly clear',2:'Partly cloudy',3:'Overcast',45:'Fog',48:'Fog',
  51:'Light drizzle',53:'Drizzle',55:'Heavy drizzle',61:'Light rain',63:'Rain',65:'Heavy rain',
  71:'Light snow',73:'Snow',75:'Heavy snow',80:'Rain showers',81:'Rain showers',82:'Violent showers',
  95:'Thunderstorm',96:'Thunderstorm',99:'Thunderstorm'};

async function loadWeather(lat, lon, label) {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=auto`;
    const d = await (await fetch(url)).json();
    document.getElementById('temp').textContent = Math.round(d.current.temperature_2m) + '°';
    document.getElementById('wdesc').textContent = WMO[d.current.weather_code] || 'Unknown';
    document.getElementById('wmeta').textContent =
      `High ${Math.round(d.daily.temperature_2m_max[0])}° · Low ${Math.round(d.daily.temperature_2m_min[0])}° · Wind ${Math.round(d.current.wind_speed_10m)} km/h`;
    document.getElementById('wplace').textContent = label;
  } catch (e) { console.warn('Weather unavailable', e); }
}

// Use the visitor's location if allowed, otherwise fall back to London.
const fallback = () => loadWeather(51.51, -0.13, '· London');
if (navigator.geolocation) {
  navigator.geolocation.getCurrentPosition(
    p => loadWeather(p.coords.latitude, p.coords.longitude, '· your location'),
    fallback, { timeout: 5000 });
} else fallback();

async function loadHeadlines() {
  try {
    const ids = await (await fetch('https://hacker-news.firebaseio.com/v0/topstories.json')).json();
    const items = await Promise.all(ids.slice(0, 5).map(id =>
      fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`).then(r => r.json())));
    const ul = document.getElementById('headlines');
    ul.innerHTML = '';
    for (const it of items) {
      if (!it || !it.title) continue;
      const host = it.url ? new URL(it.url).hostname.replace(/^www\./, '') : 'news.ycombinator.com';
      const li = document.createElement('li');
      li.innerHTML = '<span class="tag tech">Tech</span><div><a target="_blank" rel="noopener"></a><p class="muted"></p></div>';
      const a = li.querySelector('a');
      a.textContent = it.title;
      a.href = it.url || `https://news.ycombinator.com/item?id=${it.id}`;
      li.querySelector('p').textContent = `${host} · ${it.score} points · ${it.descendants || 0} comments`;
      ul.appendChild(li);
    }
    document.getElementById('hsrc').textContent = '(Hacker News)';
  } catch (e) { console.warn('Headlines unavailable', e); }
}
loadHeadlines();

// ---------- Top security headline ----------
const SEC_FEEDS = [
  ['The Hacker News', 'https://feeds.feedburner.com/TheHackersNews'],
  ['BleepingComputer', 'https://www.bleepingcomputer.com/feed/'],
  ['Krebs on Security', 'https://krebsonsecurity.com/feed/'],
  ['SecurityWeek', 'https://feeds.feedburner.com/securityweek']
];
const plain = html => new DOMParser().parseFromString(html || '', 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
const agoText = d => {
  const s = (Date.now() - d) / 1000;
  return s < 3600 ? Math.max(1, Math.round(s / 60)) + 'm ago' : s < 86400 ? Math.round(s / 3600) + 'h ago' : Math.round(s / 86400) + 'd ago';
};
async function loadSecurityHeadline() {
  const box = document.getElementById('sechead');
  try {
    const res = await Promise.allSettled(SEC_FEEDS.map(async ([src, url]) => {
      const r = await fetch('https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(url));
      const d = await r.json();
      if (d.status !== 'ok') throw new Error('feed error');
      return d.items.map(i => ({ src, title: i.title, link: i.link,
        date: new Date(String(i.pubDate).replace(' ', 'T') + 'Z'), desc: plain(i.description) }));
    }));
    const items = res.flatMap(r => r.status === 'fulfilled' ? r.value : [])
      .filter(i => !isNaN(i.date)).sort((a, b) => b.date - a.date);
    if (!items.length) throw new Error('no items');
    const seen = new Set();
    const top = items.filter(i => !seen.has(i.link) && seen.add(i.link)).slice(0, 5);
    box.replaceChildren();
    const ul = document.createElement('ul');
    ul.className = 'sec-list';
    for (const it of top) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.className = 'sec-title'; a.href = it.link; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.textContent = it.title;
      li.appendChild(a);
      const m = document.createElement('div');
      m.className = 'sec-meta';
      const tag = document.createElement('span'); tag.className = 'sec-tag'; tag.textContent = it.src;
      const t = document.createElement('span'); t.className = 'muted'; t.textContent = agoText(it.date);
      m.append(tag, t);
      li.appendChild(m);
      ul.appendChild(li);
    }
    box.appendChild(ul);
  } catch (e) {
    box.replaceChildren();
    const p = document.createElement('p'); p.className = 'muted';
    p.textContent = 'Could not load the security headline right now. Open the dashboard for the latest news.';
    box.appendChild(p);
  }
}
loadSecurityHeadline();
