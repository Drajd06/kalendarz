// Jednorazowo (i po wygaśnięciu tokenu): node setup-token.mjs
// Szyfruje token GitHub hasłem każdej osoby i zapisuje auth.json w repo AUTH_REPO. Hasła nigdzie nie są zapisywane.
import { createInterface } from 'node:readline/promises';
import { DATA_REPO, AUTH_REPO, encrypt } from './auth.js';
import { PEOPLE } from './logic.js';

const fail = msg => { console.error(msg); process.exit(1); };
const rl = createInterface({ input: process.stdin, output: process.stdout });
const token = (await rl.question('Token GitHub: ')).trim();
const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` };
const url = (repo, file) => `https://api.github.com/repos/${repo}/contents/${file}`;

const data = await fetch(url(DATA_REPO, 'data.json'), { headers });
if (!data.ok) fail(`Token nie ma dostępu do ${DATA_REPO} (HTTP ${data.status}). Nic nie zapisano.`);

// Hasła muszą się różnić: logowanie rozpoznaje osobę po samym haśle.
const auth = {}, used = new Set();
for (const person of PEOPLE) {
  let password = '';
  while (password.length < 4 || used.has(password)) {
    password = await rl.question(`Hasło dla ${person} (min. 4 znaki, inne niż pozostałych): `);
  }
  used.add(password);
  auth[person] = await encrypt(token, password);
}
rl.close();

const current = await fetch(url(AUTH_REPO, 'auth.json'), { headers });
const put = await fetch(url(AUTH_REPO, 'auth.json'), {
  method: 'PUT',
  headers,
  body: JSON.stringify({
    message: 'Nowy token / hasła',
    content: Buffer.from(JSON.stringify(auth, null, 1) + '\n').toString('base64'),
    sha: current.ok ? (await current.json()).sha : undefined,
  }),
});
if (!put.ok) fail(`Nie udało się zapisać auth.json w ${AUTH_REPO} (HTTP ${put.status}). Token musi mieć dostęp do tego repo.`);
console.log(`Gotowe. auth.json zapisany w ${AUTH_REPO}, logowanie działa od razu.`);
