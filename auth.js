// Token GitHub zaszyfrowany hasłem osoby (PBKDF2-SHA256 + AES-GCM, Web Crypto).
// Działa w przeglądarce i w Node (setup-token.mjs, test.mjs).
export const DATA_REPO = 'Drajd06/kalendarz-dane'; // prywatne repo z data.json
export const AUTH_REPO = 'Drajd06/kalendarz-auth'; // publiczne repo z auth.json (zaszyfrowane tokeny)

const ITERATIONS = 600000;
const b64 = bytes => btoa(Array.from(new Uint8Array(bytes), b => String.fromCharCode(b)).join(''));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function keyFrom(password, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encrypt(text, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(password, salt), new TextEncoder().encode(text));
  return { salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}

// Złe hasło => wyjątek (AES-GCM sprawdza integralność).
export async function decrypt({ salt, iv, ct }, password) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await keyFrom(password, unb64(salt)), unb64(ct));
  return new TextDecoder().decode(pt);
}
