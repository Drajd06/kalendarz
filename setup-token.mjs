// Jednorazowo (i po wygaśnięciu tokenu): node setup-token.mjs
// Szyfruje token GitHub hasłem każdej osoby i zapisuje auth.json. Hasła nigdzie nie są zapisywane.
import { createInterface } from 'node:readline/promises';
import { writeFileSync } from 'node:fs';
import { DATA_REPO, encrypt } from './auth.js';
import { PEOPLE } from './logic.js';

const rl = createInterface({ input: process.stdin, output: process.stdout });
const token = (await rl.question('Token GitHub: ')).trim();
const r = await fetch(`https://api.github.com/repos/${DATA_REPO}/contents/data.json`, {
  headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` },
});
if (!r.ok) {
  console.error(`Token nie ma dostępu do ${DATA_REPO} (HTTP ${r.status}). Nic nie zapisano.`);
  process.exit(1);
}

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
writeFileSync(new URL('auth.json', import.meta.url), JSON.stringify(auth, null, 1) + '\n');
console.log('Zapisano auth.json. Wyślij go na GitHuba: git add auth.json && git commit -m "Logowanie" && git push');
