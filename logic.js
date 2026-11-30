// Czysta logika kalendarza (bez DOM) – testowana w test.mjs.
export const PEOPLE = ['Mati', 'Pioter'];
export const other = p => (p === PEOPLE[0] ? PEOPLE[1] : PEOPLE[0]);

const pad = n => String(n).padStart(2, '0');
export const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const mondayOf = d => addDays(d, -((d.getDay() + 6) % 7));

// Data Wielkanocy – algorytm Meeusa/Jonesa/Butchera.
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}

// Ustawowe dni wolne w Polsce przypadające w dni robocze (niedzielne święta pominięte).
const cache = {};
export function holidays(y) {
  if (cache[y]) return cache[y];
  const e = easter(y);
  const list = [
    [new Date(y, 0, 1), 'Nowy Rok'],
    [new Date(y, 0, 6), 'Trzech Króli'],
    [addDays(e, 1), 'Poniedziałek Wielkanocny'],
    [new Date(y, 4, 1), 'Święto Pracy'],
    [new Date(y, 4, 3), 'Święto Konstytucji 3 Maja'],
    [addDays(e, 60), 'Boże Ciało'],
    [new Date(y, 7, 15), 'Wniebowzięcie NMP'],
    [new Date(y, 10, 1), 'Wszystkich Świętych'],
    [new Date(y, 10, 11), 'Święto Niepodległości'],
    [new Date(y, 11, 24), 'Wigilia'], // dzień wolny od 2025 r.
    [new Date(y, 11, 25), 'Boże Narodzenie'],
    [new Date(y, 11, 26), 'Drugi dzień świąt'],
  ].filter(([d, name]) => name !== 'Wigilia' || y >= 2025);
  return (cache[y] = Object.fromEntries(list.map(([d, name]) => [key(d), name])));
}

export const isWorkday = d => d.getDay() !== 0 && d.getDay() !== 6 && !holidays(d.getFullYear())[key(d)];
export const eventsOn = (data, k) => data.events.filter(e => e.from <= k && k <= e.to);

// Kto jeździ w danym tygodniu: co tydzień na zmianę, a każde odwrócenie (data.flips = poniedziałki)
// zamienia kolejkę od swojego tygodnia do końca.
export function weekDriver(data, d) {
  const m = mondayOf(d);
  const weeks = Math.round((m - parse(data.rotation.monday)) / 6048e5);
  const flips = (data.flips || []).filter(f => f <= key(m)).length;
  return (weeks + flips) % 2 === 0 ? data.rotation.driver : other(data.rotation.driver);
}
// Odbiór (oddanie dni do wyrównania rachunku) ma sens tylko w nie swoim tygodniu.
// Zwraca pierwszy dzień roboczy z zakresu, który jest w tygodniu osoby z wpisu, albo null.
export function ownWeekDay(data, e) {
  for (let d = parse(e.from); key(d) <= e.to; d = addDays(d, 1)) {
    if (isWorkday(d) && weekDriver(data, d) === e.who) return key(d);
  }
  return null;
}
export const isFlipped = (data, d) => (data.flips || []).includes(key(mondayOf(d)));

// Kto faktycznie jedzie danego dnia: zamiana / jazda po drugiego / odbiór (jedzie osoba z wpisu)
// > zdarzenie osoby z kolejki (wolne, L4, zaspał, mechanik: jedzie drugi) > kolejka. null = nikt.
// Zdarzenie osoby, która nie ma kolejki, nie zmienia kierowcy.
const AWAY = ['wolne', 'l4', 'zaspal', 'mechanik'];
export function driverOn(data, d) {
  const ev = eventsOn(data, key(d));
  const drove = ev.find(e => e.type === 'zamiana' || e.type === 'podwozka' || e.type === 'odbior');
  if (drove) return drove.who;
  const away = p => ev.some(e => e.who === p && AWAY.includes(e.type));
  const sched = weekDriver(data, d);
  if (!away(sched)) return sched;
  return away(other(sched)) ? null : other(sched);
}

// Od tego dnia prowadzony jest kalendarz; wcześniejszych jazd nie liczymy.
export const START = '2026-11-30';

// Licznik roku y (dni robocze bez świąt, od START), na osobę:
// driven = dni jazdy do `today` włącznie, plan = dni jazdy w całym roku wg wpisów i kolejki,
// extra = dni jazdy w nie swoim tygodniu (za drugiego),
// own[typ] / notOwn[typ] = dni zdarzeń w swoim / nie swoim tygodniu.
export function yearStats(data, y, today) {
  const s = Object.fromEntries(PEOPLE.map(p => [p, { driven: 0, plan: 0, extra: 0, own: {}, notOwn: {} }]));
  const from = `${y}-01-01` > START ? `${y}-01-01` : START;
  for (let d = parse(from); d.getFullYear() === y; d = addDays(d, 1)) {
    if (!isWorkday(d)) continue;
    const k = key(d), drv = driverOn(data, d), w = weekDriver(data, d);
    if (drv) { s[drv].plan++; if (k <= today) s[drv].driven++; if (drv !== w) s[drv].extra++; }
    for (const e of eventsOn(data, k)) {
      const c = s[e.who]?.[e.who === w ? 'own' : 'notOwn'];
      if (c) c[e.type] = (c[e.type] || 0) + 1;
    }
  }
  return s;
}
