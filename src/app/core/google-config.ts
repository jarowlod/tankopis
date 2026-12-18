/**
 * OAuth client of the "Web application" type from Google Cloud Console (APIs & Services > Credentials).
 * Not a secret: it is visible in every web page that signs in with Google. Empty = sync is hidden in the browser.
 * Android does not use it: there the app is recognized by package name + signing SHA-1 (an "Android" OAuth client).
 * Setup steps: docs/google-drive-sync.md
 */
export const GOOGLE_WEB_CLIENT_ID = '691698421489-9ogcc8b8ems6k1n43l8jdlftqlfcuqan.apps.googleusercontent.com';

/** Only the app's hidden folder on the user's Drive; the app cannot see any other files. */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
