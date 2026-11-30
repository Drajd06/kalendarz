import { PEOPLE, other, key, parse, addDays, mondayOf, holidays, isWorkday, eventsOn, weekDriver, isFlipped, driverOn, START, yearStats, ownWeekDay } from './logic.js';
import { DATA_REPO, AUTH_REPO, encrypt, decrypt } from './auth.js';

const contents = (repo, file) => `https://api.github.com/repos/${repo}/contents/${file}`;
const DATA_API = contents(DATA_REPO, 'data.json');
const AUTH_API = contents(AUTH_REPO, 'auth.json');
const AUTH_RAW = `https://raw.githubusercontent.com/${AUTH_REPO}/main/auth.json`; // zapas przy limicie API bez tokenu
const SESSION_KEY = 'kalendarz-sesja';

// chip: tekst w kratce kalendarza, {w} = osoba. ph: podpowiedź w polu notatki.
const TYPES = {
  wolne:    { label: 'Dzień wolny',       ask: 'Kto wziął wolne?',                     chip: 'Wolne: {w}' },
  l4:       { label: 'L4',                ask: 'Kto był na L4?',                       chip: 'L4: {w}' },
  zaspal:   { label: 'Zaspał',            ask: 'Kto zaspał?',                          chip: 'Zaspał: {w}' },
  zamiana:  { label: 'Zamiana',           ask: 'Kto jechał zamiast drugiego?',         chip: 'Zamiana, jechał {w}' },
  podwozka: { label: 'Jazda po drugiego', ask: 'Kto pojechał po drugiego (brak auta)?', chip: '{w} jechał po drugiego' },
  mechanik: { label: 'Mechanik',          ask: 'Czyje auto u mechanika?',              chip: 'Mechanik: {w}', ph: 'np. oddanie auta' },
  odbior:   { label: 'Odbiór',            ask: 'Kto oddaje dzień (jedzie w nie swoim tygodniu)?', chip: 'Odbiór: jechał {w}', ph: 'np. za mechanika 30.11' },
};
const WD = ['Pon', 'Wt', 'Śr', 'Czw', 'Pt'];

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const status = t => { $('#status').textContent = t; };
const pi = p => PEOPLE.indexOf(p); // klasa koloru osoby: p0 / p1 (p-1 = nikt)
const chipText = e => TYPES[e.type].chip.replace('{w}', e.who);
const chipHtml = (e, extra = '') =>
  `<span class="chip t-${e.type}">${esc(chipText(e))}${e.note ? `<small>${esc(e.note)}</small>` : ''}${extra}</span>`;
const shortDate = k => parse(k).toLocaleDateString('pl', { day: 'numeric', month: 'numeric' });

const toB64 = s => btoa(Array.from(new TextEncoder().encode(s), b => String.fromCharCode(b)).join(''));
const fromB64 = s => new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));

// Sesja trwa do zamknięcia karty: { user, token } (token odszyfrowany hasłem).
let session = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
const headers = () => ({ Accept: 'application/vnd.github+json', Authorization: `Bearer ${session.token}` });

let state = null;
let view = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let current = null; // klucz dnia otwartego w oknie
let saving = false;

const httpError = status => Object.assign(new Error(
  status === 401 ? 'token wygasł lub jest zły (401), uruchom ponownie setup-token.mjs'
    : status === 403 || status === 404 ? `brak dostępu (${status}), sprawdź uprawnienia tokenu` : `GitHub ${status}`), { status });

async function getFile(url, withToken = true) {
  const r = await fetch(`${url}?t=${Date.now()}`, {
    cache: 'no-store', headers: withToken ? headers() : { Accept: 'application/vnd.github+json' },
  });
  if (!r.ok) throw httpError(r.status);
  const j = await r.json();
  return { data: JSON.parse(fromB64(j.content)), sha: j.sha };
}

// Pobiera świeży plik, nakłada zmianę i zapisuje; przy konflikcie (409) ponawia. Zwraca dane i sha zapisu.
async function update(url, mutate, message) {
  for (let i = 0; i < 3; i++) {
    const { data, sha } = await getFile(url);
    await mutate(data);
    const r = await fetch(url, {
      method: 'PUT',
      headers: headers(),
      body: JSON.stringify({ message: `${session.user}: ${message}`, sha, content: toB64(JSON.stringify(data, null, 1) + '\n') }),
    });
    if (r.ok) return { data, sha: (await r.json()).content.sha };
    if (r.status !== 409) throw httpError(r.status);
  }
  throw new Error('ktoś zapisywał w tym samym momencie, spróbuj jeszcze raz');
}

async function save(mutate, message) {
  if (saving) return false;
  saving = true;
  status('Zapisywanie…');
  try {
    state = (await update(DATA_API, mutate, message)).data;
    render();
    status('');
    return true;
  } catch (e) {
    status(`Nie zapisano: ${e.message}`);
    return false;
  } finally {
    saving = false;
  }
}

async function refresh() {
  if (!session) return;
  try {
    state = (await getFile(DATA_API)).data;
    render();
    status('');
  } catch (e) {
    status(`Nie udało się wczytać danych: ${e.message}`);
  }
}

function dayCell(d, month, todayKey) {
  const k = key(d), hol = holidays(d.getFullYear())[k];
  const drv = driverOn(state, d);
  const cls = ['day', d.getMonth() !== month && 'out', hol && 'hol', k === todayKey && 'today'].filter(Boolean).join(' ');
  const note = hol
    ? `<span class="holname">${hol}</span>`
    : drv !== weekDriver(state, d)
      ? `<span class="drv p${pi(drv)}">${drv ? `Jedzie ${drv}` : 'Nikt nie jedzie'}</span>`
      : '';
  const chips = eventsOn(state, k).map(e => chipHtml(e)).join('');
  return `<button class="${cls}" data-k="${k}"${k === todayKey ? ' aria-current="date"' : ''}>
    <span class="num"><span class="wd">${WD[d.getDay() - 1]} </span>${d.getDate()}</span>${note}${chips}</button>`;
}

// Karta na górze: kto jedzie dziś (albo w najbliższy dzień pracy). Dotknięcie otwiera ten dzień.
function renderToday() {
  const now = new Date();
  let d = now;
  for (let i = 0; i < 14 && !isWorkday(d); i++) d = addDays(d, 1);
  const k = key(d), drv = driverOn(state, d), card = $('#todayCard');
  const date = d.toLocaleDateString('pl', { weekday: 'long', day: 'numeric', month: 'long' });
  card.className = `todaycard p${pi(drv)}`;
  card.dataset.k = k;
  card.innerHTML = `<span class="tc-when">${d === now ? `Dziś, ${date}` : `Dziś wolne. Najbliższy dzień pracy: ${date}`}</span>
    <strong class="tc-who">${drv ? `Jedzie ${drv}` : 'Nikt nie jedzie'}</strong>
    ${eventsOn(state, k).map(e => chipHtml(e)).join('')}<span class="tc-add">+ Dodaj wpis</span>`;
  card.hidden = false;
}

const weekRange = m => `${shortDate(m)} – ${shortDate(key(addDays(parse(m), 4)))}`;
const monthName = d => d.toLocaleDateString('pl', { month: 'long', year: 'numeric' });

function monthHtml(first, todayKey) {
  const m = first.getMonth(), last = new Date(first.getFullYear(), m + 1, 0);
  let mon = mondayOf(first);
  if (first.getDay() === 0 || first.getDay() === 6) mon = addDays(mon, 7); // 1. w weekend: pomiń tydzień poprzedniego miesiąca
  let html = `<section class="month"><h2 class="mtitle">${monthName(first)}</h2>
    <div class="wdays" aria-hidden="true"><span></span>${WD.map(d => `<span>${d}</span>`).join('')}</div>`;
  for (; mon <= last; mon = addDays(mon, 7)) {
    const w = weekDriver(state, mon);
    const flip = isFlipped(state, mon) ? '<span class="flip" title="Od tego tygodnia kolejka odwrócona">↻</span>' : '';
    html += `<div class="week"><button class="lane p${pi(w)}" data-w="${key(mon)}"><small>jeździ</small>${w}${flip}
      <span class="range">${weekRange(key(mon))}</span></button>`;
    for (let i = 0; i < 5; i++) html += dayCell(addDays(mon, i), m, todayKey);
    html += '</div>';
  }
  return html + '</section>';
}

// Na PC widać ten i następny miesiąc, na telefonie tylko pierwszy (CSS ukrywa drugi).
function render() {
  const next = new Date(view.getFullYear(), view.getMonth() + 1, 1);
  $('#title').innerHTML = `${monthName(view)}<span class="m2"> – ${monthName(next)}</span>`;
  if (!state) return;
  renderToday();
  const todayKey = key(new Date());
  $('#cal').innerHTML = monthHtml(view, todayKey) + monthHtml(next, todayKey);
}

const whoButtons = name => PEOPLE.map(p =>
  `<label><input type="radio" name="${name}" value="${p}" required><span class="p${pi(p)}">${p}</span></label>`).join('');

// --- logowanie ---
// auth.json z API (zawsze aktualny); przy limicie zapytań bez tokenu kopia z raw (może być kilka minut starsza).
async function fetchAuth() {
  try {
    return (await getFile(AUTH_API, false)).data;
  } catch {
    const r = await fetch(`${AUTH_RAW}?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('Nie udało się pobrać danych logowania. Spróbuj za chwilę.');
    return r.json();
  }
}

const loginDlg = $('#login'), loginForm = $('#loginForm'), L = loginForm.elements;
loginDlg.addEventListener('close', () => { if (!session) loginDlg.showModal(); }); // nie da się go zamknąć bez logowania

loginForm.addEventListener('submit', async e => {
  e.preventDefault();
  const btn = loginForm.querySelector('.primary');
  btn.disabled = true;
  $('#lError').textContent = '';
  try {
    // Samo hasło: osoba to ta, której wpis da się nim odszyfrować (hasła muszą być różne).
    const auth = await fetchAuth();
    session =await Promise.any(Object.entries(auth).map(async ([user, entry]) => ({ user, token: await decrypt(entry, L.password.value) })))
      .catch(() => { throw new Error('Złe hasło.'); });
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    loginDlg.close();
    status('Wczytywanie…');
    refresh();
  } catch (err) {
    $('#lError').textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

// --- okno dnia ---
const dayDlg = $('#day'), addForm = $('#addForm'), F = addForm.elements;
addForm.querySelector('.whoBtns').innerHTML = whoButtons('who');
addForm.querySelector('.typeBtns').innerHTML = Object.entries(TYPES).map(([v, t]) =>
  `<label><input type="radio" name="type" value="${v}" required><span class="t-${v}">${t.label}</span></label>`).join('');
const updateType = () => {
  const t = TYPES[F.type.value];
  $('#fAsk').textContent = t ? t.ask : 'Kto?';
  F.note.placeholder = t?.ph || '';
};

function fillDay() {
  const d = parse(current), hol = holidays(d.getFullYear())[current], drv = driverOn(state, d);
  $('#dTitle').textContent = d.toLocaleDateString('pl', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('#dInfo').textContent = hol ? `Święto: ${hol}` : drv ? `Jedzie ${drv}` : 'Nikt nie jedzie';
  $('#dInfo').className = `info p${hol ? '-hol' : pi(drv)}`;
  const ev = eventsOn(state, current);
  $('#dList').innerHTML = ev.length
    ? ev.map(e => `<li>${chipHtml(e, e.from !== e.to ? `<small>${shortDate(e.from)} – ${shortDate(e.to)}</small>` : '')}<button
        class="del" data-id="${esc(e.id)}">Usuń</button></li>`).join('')
    : '<li class="hint">Brak wpisów tego dnia.</li>';
}

function openDay(k) {
  if (!state) return;
  current = k;
  addForm.reset();
  $('#fError').textContent = '';
  F.from.value = F.to.value = k;
  F.who.value = session.user; // najczęściej wpis dotyczy siebie; da się zmienić
  updateType();
  fillDay();
  dayDlg.showModal();
}

$('#cal').addEventListener('click', e => {
  const b = e.target.closest('.day, .lane');
  if (b?.dataset.k) openDay(b.dataset.k);
  else if (b) openWeek(b.dataset.w);
});
$('#todayCard').addEventListener('click', e => openDay(e.currentTarget.dataset.k));

addForm.addEventListener('change', e => { if (e.target.name === 'type') updateType(); });
F.from.addEventListener('change', () => { if (F.to.value < F.from.value) F.to.value = F.from.value; });

addForm.addEventListener('submit', async e => {
  e.preventDefault();
  const ev = {
    id: Date.now().toString(36),
    type: F.type.value,
    who: F.who.value,
    from: F.from.value,
    to: F.to.value < F.from.value ? F.from.value : F.to.value,
    note: F.note.value.trim(),
  };
  const own = ev.type === 'odbior' && ownWeekDay(state, ev);
  $('#fError').textContent = own ? `Odbiór może być tylko w nie swoim tygodniu. ${shortDate(own)} to tydzień ${ev.who}.` : '';
  if (own) return;
  if (await save(d => { d.events.push(ev); }, `Dodano: ${chipText(ev)} (${ev.from}${ev.to !== ev.from ? ` – ${ev.to}` : ''})`)) dayDlg.close();
});

$('#dList').addEventListener('click', async e => {
  const id = e.target.dataset.id;
  const ev = id && state.events.find(x => x.id === id);
  if (!ev || !confirm(`Usunąć wpis „${chipText(ev)}”?`)) return;
  if (await save(d => { d.events = d.events.filter(x => x.id !== id); }, `Usunięto: ${chipText(ev)} (${ev.from})`)) fillDay();
});

// --- ustawienia ---
const setDlg = $('#settings'), setForm = $('#setForm'), S = setForm.elements;
setForm.querySelector('.whoBtns').innerHTML = whoButtons('driver');
const THEME_KEY = 'kalendarz-motyw'; // ten sam klucz w skrypcie w <head> (motyw przed pierwszym rysowaniem)
const root = document.documentElement;
const syncThemeColor = () => { $('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--paper').trim(); };
setForm.addEventListener('change', e => {
  if (e.target.name !== 'theme') return;
  root.dataset.theme = e.target.value;
  try { localStorage.setItem(THEME_KEY, e.target.value); } catch {} // tryb prywatny: motyw działa do zamknięcia karty
  syncThemeColor();
});
syncThemeColor();

$('#openSettings').addEventListener('click', () => {
  if (!state) return;
  $('#sUser').textContent = `Zalogowany: ${session.user}`;
  S.driver.value = weekDriver(state, new Date());
  S.theme.value = root.dataset.theme;
  setDlg.showModal();
});
$('#sCancel').addEventListener('click', () => setDlg.close());
$('#logout').addEventListener('click', () => { sessionStorage.removeItem(SESSION_KEY); location.reload(); });

setForm.addEventListener('submit', async e => {
  e.preventDefault();
  const now = new Date(), monday = key(mondayOf(now)), driver = S.driver.value;
  if (driver !== weekDriver(state, now) && !await save(d => {
    if (weekDriver(d, now) !== driver) setFlip(d, monday, !isFlipped(d, now));
  }, `Kolejka: od ${monday} jeździ ${driver}`)) return;
  setDlg.close();
});

// --- odwrócenie kolejki od tygodnia: data.flips = lista poniedziałków ---
const weekDlg = $('#week');
let curWeek = null;
// Ustawia stan (nie przełącza), żeby równoczesne kliknięcie drugiej osoby nie cofnęło zmiany.
const setFlip = (d, m, on) => { const f = (d.flips || []).filter(x => x !== m); d.flips = on ? [...f, m].sort() : f; };

function openWeek(m) {
  curWeek = m;
  const d = parse(m), w = weekDriver(state, d), flipped = isFlipped(state, d);
  $('#wTitle').textContent = `Tydzień ${weekRange(m)}`;
  $('#wInfo').textContent = `Jeździ ${w}`;
  $('#wInfo').className = `info p${pi(w)}`;
  $('#wText').textContent = flipped
    ? `↻ Od tego tygodnia kolejka jest odwrócona. Cofnięcie przywróci poprzednią kolejkę: ten tydzień ${other(w)}, następny ${w} i dalej na zmianę.`
    : `Na specjalną okazję możesz odwrócić kolejkę. Od tego tygodnia do końca: ten tydzień ${other(w)}, następny ${w} i dalej na zmianę. Tydzień dostanie znak ↻.`;
  $('#wFlip').textContent = flipped ? 'Cofnij odwrócenie' : 'Odwróć kolejkę od tego tygodnia';
  $('#wError').textContent = '';
  weekDlg.showModal();
}

$('#wFlip').addEventListener('click', async () => {
  const on = !isFlipped(state, parse(curWeek));
  if (await save(d => setFlip(d, curWeek, on), `${on ? 'Odwrócono kolejkę' : 'Cofnięto odwrócenie kolejki'} od ${curWeek}`)) weekDlg.close();
  else $('#wError').textContent = $('#status').textContent;
});

// --- licznik: tabela na rok, nowy rok liczy od zera, starsze lata do wyboru ---
const statsDlg = $('#stats');
const cell = n => `<td>${n || 0}</td>`;
const DATIVE = { Mati: 'Matiemu', Pioter: 'Pioterowi' };
const days = n => `${n} ${n === 1 ? 'dzień' : 'dni'}`;
const total = c => Object.values(c).reduce((a, n) => a + n, 0);

function fillStats() {
  const y = +$('#stYear').value, today = key(new Date()), s = yearStats(state, y, today);
  const row = (label, f, cls = '') => `<tr class="${cls}"><th scope="row">${label}</th>${PEOPLE.map(p => cell(f(s[p]))).join('')}</tr>`;
  const thisYear = y === new Date().getFullYear();
  $('#stBody').innerHTML = (thisYear
    ? row('Dni jazdy do dziś', x => x.driven, 'sum') + row('Dni jazdy w całym roku (plan)', x => x.plan)
    : row('Dni jazdy', x => x.plan, 'sum'))
    + row('Jazdy za drugiego', x => x.extra);
  // do oddania = różnica jazd za drugiego, liczona z faktycznego kierowcy (dwa zdarzenia jednego dnia to jeden dzień)
  const diff = s[PEOPLE[0]].extra - s[PEOPLE[1]].extra, debtor = diff > 0 ? PEOPLE[1] : PEOPLE[0];
  $('#stOwe').textContent = diff
    ? `${debtor} ma do oddania ${days(Math.abs(diff))} ${DATIVE[other(debtor)]}.`
    : 'Nikt nie ma dni do oddania.';
  const na = '<td class="na" title="Odbiór jest możliwy tylko w nie swoim tygodniu">–</td>';
  const evRow = (label, f, cls = '', noOwn = false) =>
    `<tr class="${cls}"><th scope="row">${label}</th>${PEOPLE.map(p => (noOwn ? na : cell(f(s[p].own))) + cell(f(s[p].notOwn))).join('')}</tr>`;
  $('#stEvents').innerHTML = Object.entries(TYPES).map(([t, v]) => evRow(`<span class="chip t-${t}">${v.label}</span>`, c => c[t], '', t === 'odbior')).join('')
    + evRow('Suma', total, 'sum');
  $('#stHint').textContent = `Dni robocze bez weekendów i świąt${y === parse(START).getFullYear() ? `, od ${shortDate(START)}` : ''}.`
    + ' Swój tydzień: zdarzenie w tygodniu, w którym ta osoba ma kolejkę (wtedy zwykle jedzie drugi).'
    + (thisYear ? ' Jazdy za drugiego, zdarzenia i „w całym roku” liczą też przyszłe wpisy.' : '');
}

$('#openStats').addEventListener('click', async () => {
  if (!state) return;
  await refresh();
  const sel = $('#stYear'), now = new Date().getFullYear(), first = parse(START).getFullYear();
  sel.innerHTML = Array.from({ length: now - first + 1 }, (_, i) => `<option>${now - i}</option>`).join('');
  sel.closest('label').hidden = now === first; // wybór roku dopiero, gdy jest starszy rok
  $('#stTitle').textContent = now === first ? `Licznik ${now}` : 'Licznik';
  fillStats();
  statsDlg.showModal();
});
$('#stYear').addEventListener('change', fillStats);

// --- zasady: data.json.rules = lista wersji { text, by, at }, ostatnia = aktualna ---
const rulesDlg = $('#rules'), rulesForm = $('#rulesForm'), R = rulesForm.elements;
let rulesBase = 0; // liczba wersji w chwili otwarcia, do wykrycia równoczesnej zmiany
const when = iso => new Date(iso).toLocaleString('pl', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const currentRules = () => state.rules?.at(-1)?.text || '';

function fillRules() {
  const v = state.rules || [];
  rulesBase = v.length;
  R.text.value = currentRules();
  $('#rError').textContent = '';
  $('#rInfo').textContent = v.length ? `Ostatnia zmiana: ${v.at(-1).by}, ${when(v.at(-1).at)}` : 'Brak zasad. Wpisz je i zapisz.';
  $('#rHistory').innerHTML = v.length
    ? v.map(x => `<li><details><summary><b>${esc(x.by)}</b>, ${when(x.at)}</summary><div class="ver">${
        x.text ? esc(x.text) : '<i>(puste)</i>'}</div></details></li>`).reverse().join('')
    : '<li class="hint">Brak zmian.</li>';
}

$('#openRules').addEventListener('click', async () => {
  if (!state) return;
  await refresh(); // najświeższe zasady przed edycją
  fillRules();
  rulesDlg.showModal();
});

const closeRules = e => {
  if (R.text.value !== currentRules() && !confirm('Zamknąć bez zapisywania zmian?')) return e.preventDefault();
  rulesDlg.close();
};
$('#rClose').addEventListener('click', closeRules);
rulesDlg.addEventListener('cancel', closeRules); // Escape

rulesForm.addEventListener('submit', async e => {
  e.preventDefault();
  const text = R.text.value.trimEnd();
  if (text === currentRules()) { $('#rError').textContent = 'Nic nie zmieniono.'; return; }
  const ok = await save(d => {
    d.rules ||= [];
    if (d.rules.length !== rulesBase) {
      throw new Error('ktoś zmienił zasady w międzyczasie. Skopiuj swój tekst, zamknij okno i otwórz je ponownie');
    }
    d.rules.push({ text, by: session.user, at: new Date().toISOString() });
  }, 'zmiana zasad');
  if (!ok) { $('#rError').textContent = $('#status').textContent; return; }
  fillRules();
  $('#rInfo').textContent = `Zapisano. ${$('#rInfo').textContent}`;
});

// --- zmiana hasła: token zaszyfrowany nowym hasłem trafia do auth.json ---
const passDlg = $('#passwd'), passForm = $('#passForm'), P = passForm.elements;
const sleep = ms => new Promise(r => setTimeout(r, ms));

$('#changePass').addEventListener('click', () => {
  setDlg.close();
  passForm.reset();
  $('#pError').textContent = '';
  passDlg.showModal();
});
$('#pCancel').addEventListener('click', () => passDlg.close());

// Potwierdza zmianę: GitHub oddaje już zapisany plik (to samo sha) i nowe hasło otwiera w nim token.
async function verifyPassword(password, sha) {
  for (let i = 0; i < 10; i++) {
    const f = await getFile(AUTH_API);
    if (f.sha === sha) {
      if (await decrypt(f.data[session.user], password) === session.token) return;
      break;
    }
    await sleep(1000); // GitHub może przez chwilę oddawać poprzednią wersję
  }
  throw new Error('Nie udało się potwierdzić zmiany. Spróbuj zalogować się nowym hasłem.');
}

passForm.addEventListener('submit', async e => {
  e.preventDefault();
  const password = P.p1.value, btn = passForm.querySelector('.primary');
  $('#pError').textContent = '';
  if (password !== P.p2.value) { $('#pError').textContent = 'Hasła nie są takie same.'; return; }
  if (saving) return;
  saving = true;
  btn.disabled = true;
  btn.textContent = 'Zmieniam…';
  try {
    const { sha } = await update(AUTH_API, async auth => {
      for (const [user, entry] of Object.entries(auth)) {
        if (user !== session.user && await decrypt(entry, password).then(() => true, () => false)) throw new Error('Wybierz inne hasło.');
      }
      auth[session.user] = await encrypt(session.token, password);
    }, 'zmiana hasła');
    await verifyPassword(password, sha);
    passDlg.close();
    status('Hasło zmienione. Od teraz loguj się nowym hasłem.');
  } catch (err) {
    $('#pError').textContent = err.status === 403 || err.status === 404
      ? `Nie zmieniono hasła: ${err.message}. Token musi mieć dostęp do repo ${AUTH_REPO}.`
      : `Nie zmieniono hasła: ${err.message}`;
  } finally {
    saving = false;
    btn.disabled = false;
    btn.textContent = 'Zmień hasło';
  }
});

// Dotknięcie tła zamyka okno (treść jest w .sheet, więc kliknięcie w samo <dialog> = tło).
for (const dlg of [dayDlg, setDlg, passDlg, weekDlg, statsDlg]) dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

// --- nawigacja ---
const go = n => { view = new Date(view.getFullYear(), view.getMonth() + n, 1); render(); };
$('#prev').addEventListener('click', () => go(-1));
$('#next').addEventListener('click', () => go(1));
$('#today').addEventListener('click', () => {
  view = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  render();
  scrollTo({ top: 0 });
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); }); // zmiany drugiej osoby

render();
if (session) refresh();
else { status(''); loginDlg.showModal(); }
