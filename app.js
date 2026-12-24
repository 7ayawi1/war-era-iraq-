'use strict';
const API = 'https://api2.warera.io/trpc/';
const APP = 'https://app.warera.io/';
const $ = id => document.getElementById(id);
let countries = [], current, state = {}, logos = {}, seedHistory = {}, run = 0, ctrl, timer, busy = false;

// ---------- أدوات ----------
function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.flat().filter(k => k !== null && k !== undefined));
  return node;
}
const num = v => Number.isFinite(+v) && v !== null && v !== undefined
  ? new Intl.NumberFormat('en', { notation: Math.abs(v) >= 1e6 ? 'compact' : 'standard', maximumFractionDigits: 2 }).format(v)
  : '—';
const idOf = x => typeof x === 'string' ? x : x?._id || x?.id || x?.countryId;
const byId = id => countries.find(c => c._id === idOf(id));
const nameOf = id => byId(id)?.name || 'غير معروف';
const rank = (c, key) => c?.rankings?.[key] || {};
const card = (label, value) => el('div', { className: 'card kpi' }, el('small', { textContent: label }), el('b', { textContent: value }));
const empty = text => el('small', { textContent: text });
const table = (head, rows) => el('table', {},
  el('tr', {}, head.map(h => el('th', { textContent: h }))),
  rows.map(r => el('tr', { className: 'item' }, r.map(v => el('td', {}, v)))));

// ---------- الاتصال ----------
async function api(path, input, signal) {
  const c = new AbortController();
  const stop = () => c.abort();
  if (signal?.aborted) stop();
  signal?.addEventListener('abort', stop);
  const t = setTimeout(stop, 12000);
  try {
    const url = API + path + (input ? '?input=' + encodeURIComponent(JSON.stringify(input)) : '');
    const token = localStorage.getItem('wae');
    const res = await fetch(url, { signal: c.signal, headers: token ? { 'X-API-Key': token } : {} });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    const json = await res.json();
    return json?.result?.data?.json ?? json?.result?.data ?? json;
  } finally {
    clearTimeout(t);
    signal?.removeEventListener('abort', stop);
  }
}
async function pool(items, fn, size = 5) {
  const out = [];
  for (let i = 0; i < items.length; i += size)
    out.push(...await Promise.all(items.slice(i, i + size).map(fn)));
  return out;
}
async function section(boxId, my, job) {
  const box = $(boxId);
  if (!box.childElementCount) box.append(empty('جارٍ التحميل…'));
  try {
    const nodes = await job();
    if (my === run) { box.replaceChildren(...[nodes].flat()); filter(); }
  } catch (e) {
    console.warn(e);
    if (my === run) box.replaceChildren(el('p', { className: 'error', textContent: 'تعذر تحميل هذا القسم: ' + (e.name === 'AbortError' ? 'انتهت المهلة' : e.message) }));
  }
}

// ---------- الصور ----------
const isoByName = (() => {
  const map = {}, dn = new Intl.DisplayNames(['en'], { type: 'region' });
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (const a of A) for (const b of A) {
    const n = dn.of(a + b);
    if (n !== a + b) map[n.toLowerCase()] ??= (a + b).toLowerCase();
  }
  return Object.assign(map, { iraq: 'iq', turkiye: 'tr', 'ivory coast': 'ci', 'dr congo': 'cd', congo: 'cg', 'united korea': 'kr', 'east timor': 'tl', myanmar: 'mm', palestine: 'ps', bosnia: 'ba', 'cape verde': 'cv', 'central africa': 'cf', vatican: 'va', czechia: 'cz' });
})();
function badge(name) {
  const letters = String(name || '?').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2) || '?';
  const hue = [...letters].reduce((s, ch) => s + ch.codePointAt(0) * 37, 0) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><path d="M40 2 74 21v38L40 78 6 59V21z" fill="hsl(${hue},60%,35%)" stroke="white" stroke-width="3"/><text x="40" y="50" font-size="26" text-anchor="middle" fill="white">${letters}</text></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
function apiImage(o) {
  const v = ['flag', 'flagUrl', 'image', 'avatar', 'avatarUrl', 'icon', 'logo', 'emblem', 'banner']
    .map(k => o?.[k]).find(x => typeof x === 'string' && /^(https:|\/|[\w-]+\/)/.test(x));
  return v ? new URL(v, APP).href : null;
}
function image(sources, name) {
  const list = [...sources.filter(Boolean), badge(name)];
  const img = el('img', { className: 'flag', alt: name || '', loading: 'lazy' });
  img.onerror = () => { if (list.length) img.src = list.shift(); };
  img.src = list.shift();
  return img;
}
function flag(c) {
  const name = c?.name || '';
  const code = isoByName[name.toLowerCase()] || (/^[a-z]{2}$/i.test(c?.code) ? c.code.toLowerCase() : null);
  return image([apiImage(c),
    code && `https://flagcdn.com/w80/${code}.png`,
    code && `https://hatscripts.github.io/circle-flags/flags/${code}.svg`], name);
}
const chip = id => el('span', { className: 'chip item' }, flag(byId(id)), nameOf(id));

// ---------- الرئيسية ----------
const METRICS = [['countryWealth', 'ثروة الدولة'], ['weeklyCountryDamages', 'ضرر الأسبوع'], ['countryDamages', 'الضرر الكلي'],
  ['weeklyCountryDamagesPerCitizen', 'ضرر الأسبوع للمواطن'], ['countryDevelopment', 'التطوير'],
  ['countryActivePopulation', 'السكان النشطون'], ['countryRegionDiff', 'فائض الأقاليم'], ['countryBounty', 'مكافآت الحرب']];

function renderHome() {
  const c = current;
  $('hFlag').replaceChildren(flag(c));
  $('hName').textContent = `${c.name} · ${c._id}`;
  $('kpis').replaceChildren(card('خزينة الدولة', num(c.money)),
    card('ضرر الأسبوع', num(rank(c, 'weeklyCountryDamages').value)),
    card('الضرر الكلي', num(rank(c, 'countryDamages').value)),
    card('الأراضي / القواعد / المخابئ', state.infra ? `${state.infra.regions} / ${state.infra.base ?? '—'} / ${state.infra.bunker ?? '—'}` : '…'));
  $('ranks').replaceChildren(table(['المؤشر', 'المركز', 'القيمة'], METRICS.map(([k, label]) =>
    [label, rank(c, k).rank ? '#' + rank(c, k).rank : '—', num(rank(c, k).value)])));
  renderCompare();
  renderHistory();
}
function renderCompare() {
  const other = byId($('other').value);
  if (!other || !current) return;
  const count = c => state.regionList ? state.regionList.filter(r => idOf(r.country) === c._id).length : '—';
  const row = (label, f) => [label, f(current), f(other)];
  $('compare').replaceChildren(table(['المؤشر', current.name, other.name], [
    row('الأراضي', count),
    row('الضرر الأسبوعي', c => num(rank(c, 'weeklyCountryDamages').value)),
    row('الخزينة', c => num(c.money)),
    row('التحالف', c => c.allianceId ? (state.allianceNames?.[c.allianceId] || 'منضم لتحالف') : 'لا يوجد')]));
}
async function loadCompareAlliance(my, signal) {
  const id = byId($('other').value)?.allianceId;
  if (!id || state.allianceNames?.[id]) return renderCompare();
  try {
    const a = await api('alliance.getById', { allianceId: id }, signal);
    if (my !== run) return;
    (state.allianceNames ??= {})[id] = a.name;
  } catch (e) { console.warn(e); }
  renderCompare();
}
function barChart(points) {
  if (!points.length) return empty('لا توجد بيانات');
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${points.length * 20} 100`);
  svg.setAttribute('preserveAspectRatio', 'none');
  const max = Math.max(...points.map(p => p.value), 1);
  for (const [i, p] of points.entries()) {
    const r = document.createElementNS(NS, 'rect');
    const h = p.value / max * 100;
    for (const [k, v] of Object.entries({ x: i * 20 + 3, y: 100 - h, width: 14, height: h })) r.setAttribute(k, v);
    const title = document.createElementNS(NS, 'title');
    title.textContent = `${p.label}: ${num(p.value)}`;
    r.append(title);
    svg.append(r);
  }
  return el('div', {}, svg, empty(`من ${points[0].label} إلى ${points.at(-1).label} · الأعلى ${num(max)}`));
}
function renderHistory() {
  const key = 'hist_' + current._id;
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(key)) || []; } catch {}
  const days = new Map([...(seedHistory[current._id] || []), ...saved].map(p => [p.label, p]));
  const value = rank(current, 'weeklyCountryDamages').value;
  const today = new Date().toLocaleDateString('en-CA');
  if (Number.isFinite(value)) days.set(today, { label: today, value });
  const list = [...days.values()].sort((a, b) => a.label.localeCompare(b.label)).slice(-30);
  localStorage.setItem(key, JSON.stringify(list));
  $('history').replaceChildren(barChart(list));
}

// ---------- الدفاع ----------
async function loadInfra(signal) {
  const regionList = Object.values(await api('region.getRegionsObject', null, signal));
  const mine = regionList.filter(r => idOf(r.country) === current._id);
  const count = key => mine.filter(r => Number(r.activeUpgradeLevels?.[key]) > 0).length;
  let base = null, bunker = null;
  if (mine.some(r => r.activeUpgradeLevels)) { base = count('base'); bunker = count('bunker'); }
  else {
    try {
      const raw = await api('upgrade.getMapUpgrades', null, signal);
      const ids = new Set(mine.map(r => r._id));
      const list = Array.isArray(raw) ? raw : raw?.items;
      if (list) {
        const active = type => list.filter(u => ids.has(idOf(u.region || u.regionId)) &&
          (u.upgradeType || u.type) === type && (u.status === 'active' || u.isActive)).length;
        base = active('base'); bunker = active('bunker');
      }
    } catch (e) { console.warn(e); }
  }
  return { regionList, regions: mine.length, base, bunker };
}
async function loadBattles(my, signal) {
  const data = await api('battle.getBattles', { isActive: true, countryId: current._id, limit: 50 }, signal);
  const list = data.items || [];
  const alerts = [];
  const cards = await pool(list, async b => {
    const attacking = idOf(b.attacker?.country) === current._id;
    const defending = idOf(b.defender?.country) === current._id;
    const side = attacking ? 'attacker' : 'defender';
    const a = b.attacker?.damages || 0, d = b.defender?.damages || 0;
    const pct = a + d ? Math.round(a / (a + d) * 100) : 50;
    const title = `${nameOf(b.attacker?.country)} ⚔️ ${nameOf(b.defender?.country)}`;
    const [orders, helpers] = await Promise.allSettled([
      api('battleOrder.getByBattle', { battleId: b._id, side }, signal),
      api('battleRanking.getRanking', { battleId: b._id, dataType: 'damage', type: 'country', side, limit: 5 }, signal)]);

    const active = orders.status === 'fulfilled' ? orders.value.filter(o => o.isActive !== false) : null;
    if (active && !active.length) alerts.push(`لا يوجد أوردر نشط: ${title}`);
    const close = [b.attacker, b.defender].some(s => b.roundsToWin > 1 && s?.wonRoundsCount >= b.roundsToWin - 1);
    if (close) alerts.push(`قريبة من الحسم: ${title}`);

    const bar = el('div', { className: 'bar' }, el('i'));
    bar.firstChild.style.width = pct + '%';
    return el('article', { className: 'card item' },
      el('b', {}, flag(byId(b.attacker?.country)), title, flag(byId(b.defender?.country))),
      el('p', { textContent: `${attacking ? 'نحن نهاجم' : defending ? 'نحن ندافع' : 'مشاركة حليفة'} · الجولات ${b.attacker?.wonRoundsCount ?? 0} - ${b.defender?.wonRoundsCount ?? 0}` }),
      bar,
      el('small', { textContent: `المهاجم ${num(a)} (${pct}%) · المدافع ${num(d)} (${100 - pct}%)` }),
      el('p', { textContent: active === null ? 'تعذر جلب الأوردرات' : active.length
        ? active.map(o => `📢 ${o.text || 'أوردر نشط (النص غير متاح)'} [${o.priority || '—'}]`).join(' | ') : 'لا يوجد أوردر نشط' }),
      el('div', { className: 'chips' }, helpers.status === 'fulfilled'
        ? (helpers.value.items || []).map(h => el('span', { className: 'chip' }, flag(byId(h.country)), `${nameOf(h.country)} ${num(h.value)}`))
        : empty('تعذر جلب المساعدين')),
      el('p', {}, el('a', { href: `${APP}battle/${encodeURIComponent(b._id)}`, target: '_blank', rel: 'noopener noreferrer', textContent: 'فتح المعركة في اللعبة' })));
  }, 3);
  if (my === run) {
    state.battles = list.length;
    state.alerts = alerts;
    $('radar').replaceChildren(...(alerts.length ? alerts.map(t => el('p', { className: 'item', textContent: '🚨 ' + t })) : [empty('لا توجد تنبيهات')]));
  }
  return cards.length ? cards : empty('لا توجد معارك نشطة');
}
async function loadMus(signal) {
  const data = await api('ranking.getRankingPage', { rankingType: 'muWeeklyDamages', countryId: current._id, limit: 10 }, signal);
  const rows = await pool(data.items || [], async (item, i) => {
    const id = idOf(item.mu) || item.entity || item._id;
    let mu = {};
    try { mu = await api('mu.getById', { muId: id }, signal); } catch (e) { console.warn(e); }
    return [String(item.rank ?? '—'), el('span', {}, image([apiImage(mu)], mu.name), mu.name || id), num(item.value)];
  });
  return rows.length ? table(['المركز', 'الوحدة', 'الضرر'], rows) : empty('لا توجد بيانات للوحدات');
}

// ---------- الاقتصاد ----------
async function loadDonations(my, signal) {
  const data = await api('transaction.getPaginatedTransactions', { transactionType: 'donation', countryId: current._id, limit: 100 }, signal);
  const items = (data.items || []).filter(t => t.sellerCountryId === current._id);
  const totals = new Map(), days = new Map();
  for (const t of items) {
    const id = t.buyerId || t.buyerMuId || t.buyerCountryId;
    const d = totals.get(id) || { id, total: 0, count: 0, countryId: t.buyerCountryId };
    d.total += t.money || 0; d.count++;
    totals.set(id, d);
    const day = t.createdAt?.slice(0, 10);
    if (day) days.set(day, (days.get(day) || 0) + (t.money || 0));
  }
  const donors = [...totals.values()].sort((a, b) => b.total - a.total);
  await pool(donors, async (d, i) => {
    d.name = d.id;
    if (i >= 30) return;
    try {
      const u = await api('user.getUserLite', { userId: d.id }, signal);
      d.name = u.username; d.countryId = u.country; d.avatar = apiImage(u);
    } catch (e) { console.warn(e); }
  });
  const total = donors.reduce((s, d) => s + d.total, 0);
  if (my !== run) return [];
  state.donations = items;
  state.donors = donors;
  state.total = total;
  $('money').replaceChildren(card('الدعم ضمن آخر 100 تبرع', num(total)), card('عدد المتبرعين', num(donors.length)), card('عدد التبرعات', num(items.length)));
  $('chart').replaceChildren(barChart([...days].sort().map(([label, value]) => ({ label, value }))));
  return donors.length ? table(['#', 'المتبرع', 'المبلغ'], donors.map((d, i) =>
    [String(i + 1), el('span', {}, d.countryId ? flag(byId(d.countryId)) : null, d.name), num(d.total)])) : empty('لا توجد تبرعات');
}

// ---------- الخارجية ----------
async function loadAlliance(my, signal) {
  const id = current.allianceId;
  if (!id) return empty('الدولة ليست ضمن تحالف');
  let a = {};
  try { a = await api('alliance.getById', { allianceId: id }, signal); } catch (e) { console.warn(e); }
  const name = a.name || 'تحالف (الاسم غير متاح)';
  let members = (a.members || a.countries || []).map(m => idOf(m.country || m)).filter(byId);
  if (!members.length) members = countries.filter(c => c.allianceId === id).map(c => c._id);
  if (my === run) {
    (state.allianceNames ??= {})[id] = name;
    state.alliance = name;
    renderCompare();
  }
  const override = logos[name] ? new URL(logos[name], location.href).href : null;
  return [el('h3', {}, image([override, apiImage(a)], name), name),
    el('div', { className: 'chips' }, members.map(chip))];
}

// ---------- التقرير والتصدير ----------
const snapshot = () => ({
  country: current.name, id: current._id, money: current.money,
  weeklyDamage: rank(current, 'weeklyCountryDamages').value, totalDamage: rank(current, 'countryDamages').value,
  regions: state.infra?.regions, bases: state.infra?.base, bunkers: state.infra?.bunker,
  alliance: state.alliance, activeBattles: state.battles, donations100: state.total,
  alerts: state.alerts, updated: new Date().toISOString()
});
function renderReport() {
  if (!current) return;
  const s = snapshot();
  $('summary').textContent = JSON.stringify(s, null, 2);
  $('report').value = [`🇮🇶 تقرير القادة — ${s.country}`, new Date().toLocaleString('ar-IQ'),
    `💰 الخزينة: ${num(s.money)}`, `⚔️ ضرر الأسبوع: ${num(s.weeklyDamage)}`,
    `🗺️ الأقاليم: ${s.regions ?? '—'} | القواعد: ${s.bases ?? '—'} | المخابئ: ${s.bunkers ?? '—'}`,
    `🤝 التحالف: ${s.alliance || '—'}`, `🔥 المعارك النشطة: ${s.activeBattles ?? '—'}`,
    `🎁 التبرعات (آخر 100): ${num(s.donations100)}`,
    ...(s.alerts || []).slice(0, 8).map(a => '🚨 ' + a)].join('\n');
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportCsv() {
  if (!state.donors) return alert('لم تُحمّل التبرعات بعد');
  const safe = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replaceAll('"', '""') + '"'; };
  const rows = [['المتبرع', 'الدولة', 'المبلغ', 'عدد التبرعات'],
    ...state.donors.map(d => [d.name, d.countryId ? nameOf(d.countryId) : '', d.total, d.count])];
  download('donations.csv', '\uFEFF' + rows.map(r => r.map(safe).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); $('status').textContent = 'تم النسخ'; }
  catch { $('status').textContent = 'تعذر النسخ، انسخ النص من تبويب الوزارات'; }
}

// ---------- التحميل ----------
async function load() {
  const my = ++run;
  ctrl?.abort();
  ctrl = new AbortController();
  const { signal } = ctrl;
  busy = true;
  $('status').textContent = 'جارٍ التحديث…';
  try {
    const data = await api('country.getAllCountries', null, signal);
    if (my !== run) return;
    countries = [...data].sort((a, b) => a.name.localeCompare(b.name));
    const wanted = $('country').value || localStorage.getItem('country');
    current = byId(wanted) || countries.find(c => c.name === 'Iraq') || countries[0];
    const other = $('other').value;
    for (const sel of [$('country'), $('other')])
      sel.replaceChildren(...countries.map(c => el('option', { value: c._id, textContent: c.name })));
    $('country').value = current._id;
    $('other').value = byId(other)?._id || countries.find(c => c._id !== current._id)?._id;
    if (state.id !== current._id) {
      state = { id: current._id };
      for (const id of ['infra', 'radar', 'battles', 'mus', 'money', 'chart', 'donors', 'alliance']) $(id).replaceChildren();
    }
    renderHome();
    $('allies').replaceChildren(...(current.allies?.length ? current.allies.map(chip) : [empty('لا يوجد حلفاء مباشرون')]));
    renderReport();

    await Promise.all([
      section('infra', my, async () => {
        const info = await loadInfra(signal);
        if (my !== run) return [];
        state.infra = info; state.regionList = info.regionList;
        renderHome();
        return [card('القواعد الفعالة', info.base ?? '—'), card('المخابئ الفعالة', info.bunker ?? '—'),
          card('الأقاليم', info.regions), card('الحلفاء المباشرون', current.allies?.length || 0)];
      }),
      section('battles', my, () => loadBattles(my, signal)),
      section('mus', my, () => loadMus(signal)),
      section('donors', my, () => loadDonations(my, signal)),
      section('alliance', my, () => loadAlliance(my, signal)),
      loadCompareAlliance(my, signal)
    ]);
    if (my !== run) return;
    renderReport();
    filter();
    $('status').textContent = '';
    $('updated').textContent = 'آخر تحديث: ' + new Date().toLocaleTimeString('ar-IQ');
  } catch (e) {
    if (my === run) $('status').textContent = 'تعذر الاتصال بالـ API: ' + e.message;
  } finally {
    if (my === run) busy = false;
  }
}
function filter() {
  const q = $('search').value.trim().toLowerCase();
  document.querySelectorAll('#ranks .item, #battles .item, #donors .item')
    .forEach(n => { n.hidden = !n.textContent.toLowerCase().includes(q); });
}
function go(tab) {
  document.querySelectorAll('section').forEach(s => { s.hidden = s.dataset.tab !== tab; });
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.go === tab));
  $('drawer').hidden = true;
  scrollTo(0, 0);
}

document.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => go(b.dataset.go); });
document.querySelectorAll('.csv').forEach(b => { b.onclick = exportCsv; });
$('openDrawer').onclick = () => { $('drawer').hidden = false; };
$('closeDrawer').onclick = () => { $('drawer').hidden = true; };
$('refresh').onclick = load;
$('search').oninput = filter;
$('country').onchange = () => { localStorage.setItem('country', $('country').value); load(); };
$('other').onchange = () => loadCompareAlliance(run, ctrl.signal);
$('copy').onclick = () => { if (current) { renderReport(); copy($('report').value.split('\n').slice(0, 7).join('\n')); } };
$('copyReport').onclick = () => copy($('report').value);
$('donJson').onclick = () => state.donations && download('donations.json', JSON.stringify(state.donations, null, 2), 'application/json');
$('countryJson').onclick = () => current && download('country.json', JSON.stringify({ summary: snapshot(), raw: current }, null, 2), 'application/json');
$('saveToken').onclick = () => {
  const t = $('token').value.trim();
  if (!t.startsWith('wae_')) return alert('التوكن يجب أن يبدأ بـ wae_');
  localStorage.setItem('wae', t); $('token').value = ''; load();
};
$('clearToken').onclick = () => { localStorage.removeItem('wae'); $('token').value = ''; load(); };
$('auto').onchange = e => {
  clearInterval(timer);
  if (e.target.checked) timer = setInterval(() => { if (!busy && !document.hidden) load(); }, 60000);
};

(async () => {
  const json = url => fetch(url).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  [logos, seedHistory] = await Promise.all([json('data/alliance-logos.json'), json('data/history.json')]);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn);
  load();
})();
