# Tankopis

Dziennik pojazdu: tankowania, serwisy, naprawy, przeglądy. Angular 18 (standalone + signals), Ionic 8, Capacitor 8, offline-first na SQLite.

- Android: natywny SQLite (`@capacitor-community/sqlite`), pakiet `pl.tankopis.app`, targetSdk 36.
- Przeglądarka: ten sam kod przez `jeep-sqlite` (sql.js + IndexedDB). `sql.js` jest przypięty do 1.11.0, bo taką wersję ma w sobie jeep-sqlite 2.8.0; inna wersja `sql-wasm.wasm` kończy się `LinkError`.

## Uruchomienie

```bash
npm install
npm start              # http://localhost:4200
npm test               # testy statystyk i CSV (ChromeHeadless, ustaw CHROME_BIN jeśli trzeba)
npm run android        # build + cap sync + Android Studio (wymaga Android SDK)
```

## Struktura

- `src/app/core/models.ts` – Vehicle, VehicleEvent (FUEL, SERVICE, REPAIR, INSPECTION, INSURANCE, TIRES, OTHER), FuelEntry, Reminder
- `src/app/core/db.service.ts` – schemat i dostęp do SQLite
- `src/app/core/repo.service.ts` – operacje na danych, eksport/przywracanie (w jednej transakcji)
- `src/app/core/stats.ts` – spalanie metodą „od pełna do pełna”, koszty
- `src/app/core/csv.ts` – CSV (`;`, UTF-8 z BOM, import przyjmuje też `,` i przecinek dziesiętny), walidacja kopii JSON
- `src/app/pages/` – pojazdy, oś czasu, formularz zdarzenia/tankowania, statystyki, eksport/import

## Eksport / import

- JSON: pełna kopia; przywrócenie zastępuje wszystkie dane (przy błędzie nic się nie zmienia).
- CSV: `vehicle;type;date;odometer;cost;liters;pricePerLiter;fullTank;note`; import dopisuje zdarzenia, nieznane pojazdy tworzy po nazwie, błędne wiersze pomija i wypisuje.

## Loga marek

`public/brands/*.png` to miniatury z [car-logos-dataset](https://github.com/filippofilip95/car-logos-dataset) v2.8.0 (licencja MIT, szczegóły w `public/brands/NOTICE.txt`). Same loga są znakami towarowymi producentów; aplikacja pokazuje je tylko jako oznaczenie marki auta użytkownika. Gdy marki nie ma w zestawie (`src/app/core/brands.ts`), wyświetlane są inicjały pojazdu.

## Synchronizacja z Dyskiem Google

Opcjonalna: po połączeniu konta Google dane są synchronizowane z ukrytym folderem aplikacji na Dysku (zakres `drive.appdata`), więc telefon i PWA widzą to samo. Kod: `src/app/core/sync.service.ts` (kiedy i co), `sync-merge.ts` (scalanie trójstronne per wiersz, testy w `sync-merge.spec.ts`), `drive.ts` (REST API Dysku), `google-auth.ts` (Google Identity Services w przeglądarce, natywny `GoogleAuthPlugin.java` na Androidzie).
Konfiguracja Google Cloud (client ID, ekran zgody): [docs/google-drive-sync.md](docs/google-drive-sync.md). Bez `GOOGLE_WEB_CLIENT_ID` w `src/app/core/google-config.ts` sekcja jest ukryta w przeglądarce.

## Zdjęcia i OCR

Przy wpisie można dołączyć zdjęcie paragonu/faktury albo licznika. Zdjęcia są zmniejszane (do 1600 px, JPEG) i trzymane w bazie, razem z kopią JSON.
Tekst odczytuje Tesseract.js na urządzeniu, bez internetu: silnik (`tesseract.js-core`) i model języka polskiego (`@tesseract.js-data/pol`)
są kopiowane do `assets/tesseract` przy budowaniu (ok. 14 MB). Odczytane wartości są tylko podpowiedzią — trafiają do formularza po „Wstaw”.

## Ikona aplikacji

Źródła są w `resources/` (SVG, kolor `#1D9E75`): `icon.svg` (pełna ikona), `icon-foreground.svg` i `icon-background.svg` (warstwy adaptive icon Androida, glif w bezpiecznej strefie 66/108), `icon-monochrome.svg` (ikony tematyczne Android 13+).
Po zmianie SVG uruchom `npm run icons`: skrypt `scripts/generate-icons.mjs` (sharp) odtwarza favicon, ikony PWA z `public/manifest.webmanifest` i `mipmap-*` w `android/`.
