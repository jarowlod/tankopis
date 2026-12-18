# Synchronizacja z Dyskiem Google — konfiguracja

Tankopis trzyma dane lokalnie (SQLite) i po połączeniu konta Google synchronizuje je z **ukrytym folderem aplikacji**
(`appDataFolder`) na Dysku Google tego konta. Zakres uprawnień to tylko `https://www.googleapis.com/auth/drive.appdata`:
aplikacja nie widzi żadnych innych plików, a jej pliki nie pokazują się na liście plików Dysku
(widać je w Dysk → Ustawienia → Zarządzaj aplikacjami, tam też można je usunąć).

Telefon (Android) i PWA zalogowane tym samym kontem widzą te same dane.

## Jak to działa

- Synchronizacja: przy starcie, 2 s po każdym zapisie, po powrocie do aplikacji, po odzyskaniu internetu i ręcznie
  (ikona chmury w nagłówku albo „Dane i synchronizacja” → „Synchronizuj teraz”).
- Na Dysku: `tankopis-data.json` (wszystkie wiersze, zdjęcia bez treści) + po jednym pliku `photo-<id>` na zdjęcie.
- Scalanie trójstronne per wiersz (`src/app/core/sync-merge.ts`): zmiana z jednej strony wygrywa, usunięcie też;
  zmiana tego samego wpisu na dwóch urządzeniach — wygrywa urządzenie, które właśnie synchronizuje;
  edycja wygrywa z usunięciem. Pierwsze połączenie, gdy dane są i tu, i na Dysku: aplikacja pyta, co zrobić.
- Nie są synchronizowane: ustawienia interwałów planowanych zdarzeń (trzymane per urządzenie w `localStorage`).
- PWA: token Google ważny godzinę. Odnowienie otwiera okienko Google, a przeglądarka pozwala na to tylko po dotknięciu,
  więc po godzinie bezczynności ikona chmury zmienia się na ostrzeżenie — jedno dotknięcie odnawia sesję i synchronizuje.
  Android odnawia token sam, w tle.

## Konfiguracja Google Cloud (jednorazowo)

1. Wejdź na <https://console.cloud.google.com/>, utwórz projekt, np. **Tankopis**.
2. **APIs & Services → Library** → wyszukaj **Google Drive API** → **Enable**.
3. **Google Auth Platform** (dawniej „OAuth consent screen”) → **Get started**:
   - App name: `Tankopis`, User support email: Twój adres.
   - Audience: **External**.
   - Contact information: Twój adres → zaakceptuj zasady → **Create**.
4. **Google Auth Platform → Data access → Add or remove scopes** → dodaj ręcznie
   `https://www.googleapis.com/auth/drive.appdata` → **Update** → **Save**.
5. **Google Auth Platform → Audience**:
   - Na start zostaw **Testing** i w **Test users** dodaj swój adres Gmail (i każdy inny, który ma się logować).
     Uwaga: w trybie Testing zgoda wygasa po 7 dniach i trzeba się połączyć ponownie.
   - Docelowo **Publish app** (Production). `drive.appdata` nie jest zakresem z listy „restricted”, więc nie trzeba
     audytu bezpieczeństwa; Google może poprosić o weryfikację marki (nazwa, logo, polityka prywatności).
6. **Google Auth Platform → Clients → Create client** — klient **Web application** (dla PWA):
   - Name: `Tankopis web`
   - Authorized JavaScript origins:
     - `https://jarowlod.github.io`
     - `http://localhost:4200` (do `npm start`)
   - Redirect URIs: puste (aplikacja używa okienka popup).
   - Skopiuj **Client ID** (`…apps.googleusercontent.com`) i wpisz go w `src/app/core/google-config.ts`
     jako `GOOGLE_WEB_CLIENT_ID`. To nie jest sekret — można go commitować.
7. **Clients → Create client** — klient **Android** (dla aplikacji na telefon):
   - Package name: `pl.tankopis.app`
   - SHA-1 certificate fingerprint: odcisk klucza, którym podpisujesz APK. Dla wersji debug:
     ```bash
     keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android -keypass android | grep SHA1
     ```
     Dla wersji release — SHA-1 Twojego keystore'a (a przy Google Play App Signing: SHA-1 „App signing key”
     z Play Console → Setup → App integrity). Każdy klucz to osobny klient Android.
   - W kodzie nic nie wpisujesz: Google rozpoznaje aplikację po pakiecie i SHA-1.

## Sprawdzenie

- PWA: `npm start` → strzałki w nagłówku → **Połącz z kontem Google** → wybór konta i zgoda.
- Android: `npm run android` (Android Studio), Gradle pobierze `play-services-auth`; na telefonie musi być
  zalogowane konto Google. Błąd „Developer console is not set up correctly” / `[16]` oznacza zwykle niezgodny SHA-1
  albo pakiet w kliencie Android.
