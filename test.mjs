// Uruchom: node test.mjs
import assert from 'node:assert/strict';
import { key, parse, easter, holidays, weekDriver, driverOn, isFlipped, yearStats, ownWeekDay } from './logic.js';
import { encrypt, decrypt } from './auth.js';

assert.equal(key(easter(2025)), '2025-04-20');
assert.equal(key(easter(2026)), '2026-04-05');
assert.equal(key(easter(2027)), '2027-03-28');

const h26 = holidays(2026);
assert.equal(h26['2026-04-06'], 'Poniedziałek Wielkanocny');
assert.equal(h26['2026-06-04'], 'Boże Ciało');
assert.equal(h26['2026-12-24'], 'Wigilia');
assert.equal(holidays(2024)['2024-12-24'], undefined);

const data = {
  rotation: { monday: '2026-11-30', driver: 'Mati' },
  events: [
    { id: 'a', type: 'l4', who: 'Mati', from: '2026-12-01', to: '2026-12-02' },
    { id: 'b', type: 'zamiana', who: 'Mati', from: '2026-12-08', to: '2026-12-08' },
    { id: 'c', type: 'wolne', who: 'Mati', from: '2026-12-10', to: '2026-12-10' },
    { id: 'd', type: 'wolne', who: 'Pioter', from: '2026-12-10', to: '2026-12-10' },
  ],
};
assert.equal(weekDriver(data, parse('2026-12-04')), 'Mati');
assert.equal(weekDriver(data, parse('2026-12-07')), 'Pioter');
assert.equal(weekDriver(data, parse('2026-11-27')), 'Pioter'); // tydzień wcześniej
assert.equal(weekDriver(data, parse('2026-11-20')), 'Mati');
assert.equal(driverOn(data, parse('2026-11-30')), 'Mati');
assert.equal(driverOn(data, parse('2026-12-01')), 'Pioter'); // Mati na L4
assert.equal(driverOn(data, parse('2026-12-08')), 'Mati'); // zamiana
assert.equal(driverOn(data, parse('2026-12-10')), null); // obaj wolne
// zmiana czasu (marzec) nie psuje liczenia tygodni
assert.equal(weekDriver(data, parse('2027-03-29')), weekDriver(data, parse('2027-03-26')) === 'Mati' ? 'Pioter' : 'Mati');

// zdarzenie osoby z kolejki zmienia kierowcę, zdarzenie drugiej osoby nie
const ev2 = {
  rotation: { monday: '2026-11-30', driver: 'Pioter' },
  events: [
    { id: 'm', type: 'mechanik', who: 'Pioter', from: '2026-11-30', to: '2026-11-30' },
    { id: 'z', type: 'zaspal', who: 'Mati', from: '2026-12-01', to: '2026-12-01' },
    { id: 'p', type: 'podwozka', who: 'Mati', from: '2026-12-02', to: '2026-12-02' },
    { id: 'l', type: 'l4', who: 'Mati', from: '2026-12-31', to: '2027-01-04' }, // przełom roku: Nowy Rok i weekend nie liczone
  ],
};
assert.equal(driverOn(ev2, parse('2026-11-30')), 'Mati');
assert.equal(driverOn(ev2, parse('2026-12-01')), 'Pioter');
assert.equal(driverOn(ev2, parse('2026-12-02')), 'Mati');
const one = e => ({ ...ev2, events: [{ ...e, from: '2026-11-30', to: '2026-11-30' }] }); // 30.11 = tydzień Piotera
assert.equal(driverOn(one({ type: 'odbior', who: 'Mati' }), parse('2026-11-30')), 'Mati'); // Mati oddaje dzień w tygodniu Piotera
assert.equal(ownWeekDay(ev2, { who: 'Mati', from: '2026-11-30', to: '2026-12-06' }), null);
assert.equal(ownWeekDay(ev2, { who: 'Mati', from: '2026-12-04', to: '2026-12-08' }), '2026-12-07'); // 7.12 to tydzień Matiego
// odbiór Piotera w tygodniu Matiego zmniejsza jego dług
const owe = { ...ev2, events: [...ev2.events, { type: 'odbior', who: 'Pioter', from: '2026-12-07', to: '2026-12-07' }] };
assert.deepEqual([yearStats(owe, 2026, '2026-12-31').Mati.extra, yearStats(owe, 2026, '2026-12-31').Pioter.extra], [2, 1]);
assert.equal(driverOn(one({ type: 'wolne', who: 'Mati' }), parse('2026-11-30')), 'Pioter');

// odwrócenie kolejki od tygodnia działa do końca, dwa odwrócenia się znoszą
const fl = { ...ev2, events: [], flips: ['2026-12-14'] };
assert.equal(weekDriver(fl, parse('2026-12-11')), 'Mati');
assert.equal(weekDriver(fl, parse('2026-12-14')), 'Mati');
assert.equal(weekDriver(fl, parse('2026-12-21')), 'Pioter');
assert.ok(isFlipped(fl, parse('2026-12-16')) && !isFlipped(fl, parse('2026-12-21')));
assert.equal(weekDriver({ ...fl, flips: ['2026-12-14', '2026-12-28'] }, parse('2027-01-04')), weekDriver(ev2, parse('2027-01-04')));

// licznik: od 30.11.2026, bez weekendów i świąt (24–26.12), jazdy do dziś i w całym roku
const st = yearStats(ev2, 2026, '2026-12-02');
assert.deepEqual([st.Mati.driven, st.Pioter.driven], [2, 1]);
assert.equal(st.Mati.plan + st.Pioter.plan, 22); // 24 dni robocze od 30.11 minus Wigilia i 25.12 (26.12 to sobota)
assert.equal(st.Pioter.own.mechanik, 1); // w tygodniu Piotera
assert.equal(st.Mati.notOwn.zaspal, 1); // w tygodniu Piotera, nie zmienia kierowcy
assert.deepEqual([st.Mati.extra, st.Pioter.extra], [2, 0]); // 30.11 za mechanika Piotera, 2.12 jazda po drugiego
assert.equal(st.Mati.notOwn.l4, 1); // 31.12 w 2026, tydzień Piotera
assert.equal(yearStats(ev2, 2027, '2026-12-02').Mati.own.l4, 1); // 4.01 w 2027 (tydzień Matiego), nowy rok liczy osobno
assert.equal(yearStats(ev2, 2025, '2026-12-02').Mati.plan, 0); // przed startem kalendarza

const box = await encrypt('github_pat_abc', 'hasło-ąę');
assert.equal(await decrypt(box, 'hasło-ąę'), 'github_pat_abc');
await assert.rejects(decrypt(box, 'złe'));
assert.ok(!JSON.stringify(box).includes('github_pat_abc'));

console.log('OK');
