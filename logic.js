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

export const eventsOn = (data, k) => data.events.filter(e => e.from <= k && k <= e.to);

// Kto jeździ w danym tygodniu wg stałej kolejności (co tydzień na zmianę).
export function weekDriver(data, d) {
  const weeks = Math.round((mondayOf(d) - parse(data.rotation.monday)) / 6048e5);
  return weeks % 2 === 0 ? data.rotation.driver : other(data.rotation.driver);
}

// Kto faktycznie jedzie danego dnia: zamiana > nieobecność (wolne/L4) > kolejność. null = nikt.
export function driverOn(data, d) {
  const ev = eventsOn(data, key(d));
  const swap = ev.find(e => e.type === 'zamiana');
  if (swap) return swap.who;
  const away = p => ev.some(e => e.who === p && (e.type === 'wolne' || e.type === 'l4'));
  const sched = weekDriver(data, d);
  if (!away(sched)) return sched;
  return away(other(sched)) ? null : other(sched);
}
