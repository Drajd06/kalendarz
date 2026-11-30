# Kalendarz jeżdżenia

Kalendarz dojazdów do pracy (pon–pt). Mati i Pioter jeżdżą na zmianę co tydzień. Polskie święta są liczone automatycznie.
Wpisy (wolne, L4, zaspanie, zamiana, jazda po drugiego, mechanik) są zapisywane przez GitHub API.
Kliknięcie w pole „jeździ” odwraca kolejkę od tego tygodnia do końca (znak ↻). „Licznik” pokazuje dni jazdy i zdarzenia osobno dla każdego roku.

## Jak to działa

- **To repo** zawiera samą stronę (GitHub Pages).
- **Prywatne repo `kalendarz-dane`** zawiera `data.json` z wpisami. Każda zmiana to commit, więc cała historia zostaje.
- **Publiczne repo `kalendarz-auth`** zawiera `auth.json`: token GitHub zaszyfrowany osobno hasłem każdej osoby (PBKDF2 + AES-GCM).
  Przy wejściu na stronę hasło odszyfrowuje token i rozpoznaje osobę. Bez hasła nie da się odczytać ani zmienić danych.
  Hasła nie są nigdzie zapisane.
- Push kodu do tego repo nie może nadpisać danych ani haseł, bo leżą w innych repo.

## Pierwsze uruchomienie / nowy token

1. Utwórz token: <https://github.com/settings/personal-access-tokens/new>
   - *Repository access*: **Only select repositories**, wybierz `kalendarz-dane` i `kalendarz-auth` (tylko te dwa),
   - *Permissions → Contents*: **Read and write**,
   - ustaw datę ważności (np. rok). Gdy wygaśnie, strona pokaże błąd 401. Wtedy powtórz te kroki.
2. W folderze projektu uruchom w terminalu:
   ```
   node setup-token.mjs
   ```
   Wklej token, potem wpisz hasło dla Mati i dla Pioter (muszą być różne, bo strona rozpoznaje osobę po haśle).
   Skrypt sprawdzi token i od razu zapisze `auth.json` w `kalendarz-auth`. Logowanie działa od razu.

Na telefonie: menu przeglądarki → **Dodaj do ekranu głównego**. Strona otwiera się wtedy jak aplikacja.

## Zmiana hasła

Po zalogowaniu: ⚙ → **Zmień hasło** → wpisz nowe hasło dwa razy. Strona zapisuje je w `kalendarz-auth`,
sprawdza, że GitHub oddaje już nową wersję i że nowe hasło ją otwiera, i dopiero wtedy pokazuje „Hasło zmienione”.

## Bezpieczeństwo

- `auth.json` jest publiczny. Siła ochrony zależy od haseł.
  Krótkie hasła da się złamać, próbując wszystkich kombinacji na mocnym komputerze. Używaj długich haseł (np. 3–4 słowa).
- Stare wersje `auth.json` zostają w historii repo. Kto znał stare hasło, może nim odszyfrować token ze starej wersji.
  Żeby odciąć taką osobę, wymień token: nowy token, `node setup-token.mjs`, a stary token usuń na GitHubie.
- Token ma dostęp tylko do `kalendarz-dane` i `kalendarz-auth`. Nawet po złamaniu hasła ktoś może zmienić wpisy,
  ale nie kod strony. Historia w `kalendarz-dane` pozwala wszystko przywrócić.
- Nigdy nie wrzucaj samego tokenu do żadnego repo.

## Test logiki

```
node test.mjs
```
