# Kalendarz jeżdżenia

Kalendarz dojazdów do pracy (pon–pt). Mati i Pioter jeżdżą na zmianę co tydzień. Polskie święta są liczone automatycznie.
Wpisy (wolne, L4, zaspanie, zamiana, jazda po drugiego, mechanik) są zapisywane przez GitHub API.

## Jak to działa

- **To repo** zawiera samą stronę (GitHub Pages).
- **Prywatne repo `kalendarz-dane`** zawiera `data.json` z wpisami. Każda zmiana to commit, więc cała historia zostaje.
- **`auth.json`** zawiera token GitHub do `kalendarz-dane`, zaszyfrowany osobno hasłem każdej osoby (PBKDF2 + AES-GCM).
  Przy wejściu na stronę hasło odszyfrowuje token. Bez hasła nie da się odczytać ani zmienić danych. Hasła nie są nigdzie zapisane.
- Push kodu do tego repo nie może nadpisać danych, bo dane są w innym repo.

## Pierwsze uruchomienie / nowy token

1. Utwórz token: <https://github.com/settings/personal-access-tokens/new>
   - *Repository access*: **Only select repositories**, wybierz `kalendarz-dane` (tylko to repo),
   - *Permissions → Contents*: **Read and write**,
   - ustaw datę ważności (np. rok). Gdy wygaśnie, strona pokaże błąd 401. Wtedy powtórz te kroki.
2. W folderze projektu uruchom w terminalu:
   ```
   node setup-token.mjs
   ```
   Wklej token, potem wpisz hasło dla Mati i dla Pioter (muszą być różne, bo strona rozpoznaje osobę po haśle).
   Skrypt sprawdzi token i zapisze `auth.json`.
3. Wyślij plik na GitHuba:
   ```
   git add auth.json
   git commit -m "Logowanie"
   git push
   ```
4. Po minucie wejdź na stronę i zaloguj się.

Na telefonie: menu przeglądarki → **Dodaj do ekranu głównego**. Strona otwiera się wtedy jak aplikacja.

Zmiana hasła wygląda tak samo: ponownie `node setup-token.mjs` (ten sam albo nowy token), potem commit i push `auth.json`.

## Bezpieczeństwo

- `auth.json` jest publiczny (strona na Pages jest publiczna). Siła ochrony zależy od haseł.
  Krótkie hasła da się złamać, próbując wszystkich kombinacji na mocnym komputerze. Używaj długich haseł (np. 3–4 słowa).
- Token ma dostęp tylko do `kalendarz-dane`. Nawet po złamaniu hasła ktoś może zmienić wpisy, ale nie kod strony.
  Historia w `kalendarz-dane` pozwala wszystko przywrócić.
- Nigdy nie wrzucaj samego tokenu do żadnego repo.

## Test logiki

```
node test.mjs
```
