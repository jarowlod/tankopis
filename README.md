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
