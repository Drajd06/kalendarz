// Uruchom: node test.mjs
import assert from 'node:assert/strict';
import { key, parse, easter, holidays, weekDriver, driverOn } from './logic.js';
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

const box = await encrypt('github_pat_abc', 'hasło-ąę');
assert.equal(await decrypt(box, 'hasło-ąę'), 'github_pat_abc');
await assert.rejects(decrypt(box, 'złe'));
assert.ok(!JSON.stringify(box).includes('github_pat_abc'));

console.log('OK');
