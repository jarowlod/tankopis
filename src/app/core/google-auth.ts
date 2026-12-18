import { Injectable } from '@angular/core';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { DRIVE_SCOPE, GOOGLE_WEB_CLIENT_ID } from './google-config';

/** Native side: android/app/src/main/java/pl/tankopis/app/GoogleAuthPlugin.java (Google Identity AuthorizationClient). */
interface NativeGoogleAuth {
  authorize(o: { interactive: boolean }): Promise<{ accessToken: string }>;
}
const Native = registerPlugin<NativeGoogleAuth>('TankopisGoogleAuth');

/** Thrown when a token is needed but getting one requires the user (consent screen or a popup the browser would block). */
export class SignInRequired extends Error {
  constructor() {
    super('Zaloguj się ponownie do Google');
  }
}

interface Token {
  value: string;
  expiresAt: number;
}

// Google Identity Services (https://accounts.google.com/gsi/client), only the part used here.
interface GisTokenResponse { access_token?: string; expires_in?: number; error?: string; error_description?: string }
interface GisTokenClient { requestAccessToken(o?: { prompt?: string; login_hint?: string }): void }
declare const google: {
  accounts: {
    oauth2: {
      initTokenClient(c: {
        client_id: string;
        scope: string;
        callback: (r: GisTokenResponse) => void;
        error_callback?: (e: { type: string; message?: string }) => void;
      }): GisTokenClient;
    };
  };
};

const TOKEN_KEY = 'tk-google-token';
const NATIVE_TOKEN_TTL = 50 * 60_000; // Android does not report expiry; Google tokens live 60 min.
const MARGIN = 2 * 60_000;

/**
 * Access tokens for the Drive appdata scope.
 * - Android: Google Play services AuthorizationClient; after the first consent it returns fresh tokens silently.
 * - Browser/PWA: Google Identity Services token client (popup). A token lives an hour and renewing it opens a popup,
 *   which the browser allows only right after a tap, so without one the caller gets SignInRequired.
 */
@Injectable({ providedIn: 'root' })
export class GoogleAuthService {
  readonly native = Capacitor.getPlatform() === 'android';
  readonly available = this.native || (Capacitor.getPlatform() === 'web' && !!GOOGLE_WEB_CLIENT_ID);
  private token: Token | null = this.native ? null : readToken();
  private gis?: GisTokenClient;
  private gisLoad?: Promise<void>;
  private pending?: { resolve: (t: Token) => void; reject: (e: unknown) => void };

  /** Loads the Google script ahead of time, so a later tap can open the popup without awaiting anything first. */
  preload(): Promise<void> {
    if (this.native || !this.available) return Promise.resolve();
    this.gisLoad ??= loadScript('https://accounts.google.com/gsi/client').then(() => {
      this.gis = google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_WEB_CLIENT_ID,
        scope: DRIVE_SCOPE,
        callback: r => {
          const p = this.pending;
          this.pending = undefined;
          if (r.access_token) p?.resolve({ value: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 });
          else p?.reject(new Error(r.error_description || r.error || 'Google odrzucił logowanie'));
        },
        error_callback: e => {
          const p = this.pending;
          this.pending = undefined;
          p?.reject(e.type === 'popup_failed_to_open' ? new SignInRequired() : new Error(e.type === 'popup_closed' ? 'Okno logowania zamknięte' : e.message || e.type));
        },
      });
    });
    return this.gisLoad;
  }

  hasValidToken(): boolean {
    return !!this.token && this.token.expiresAt - MARGIN > Date.now();
  }

  /**
   * A valid access token. interactive = called right after the user's tap: may show the consent screen / popup.
   * Otherwise only silent ways are tried and SignInRequired is thrown when they are not enough.
   */
  async getToken(interactive: boolean): Promise<string> {
    if (this.hasValidToken()) return this.token!.value;
    if (this.native) {
      try {
        const { accessToken } = await Native.authorize({ interactive });
        this.token = { value: accessToken, expiresAt: Date.now() + NATIVE_TOKEN_TTL };
        return accessToken;
      } catch (e) {
        if ((e as { code?: string }).code === 'CONSENT_REQUIRED') throw new SignInRequired();
        throw e;
      }
    }
    if (!this.available) throw new Error('Logowanie Google nie jest skonfigurowane (GOOGLE_WEB_CLIENT_ID)');
    if (!interactive || !this.gis) throw new SignInRequired();
    // Synchronous from here to requestAccessToken: the popup must open within the tap's user activation.
    this.pending?.reject(new Error('Przerwano'));
    const token = new Promise<Token>((resolve, reject) => (this.pending = { resolve, reject }));
    this.gis.requestAccessToken({ prompt: '' });
    this.token = await token;
    localStorage.setItem(TOKEN_KEY, JSON.stringify(this.token));
    return this.token.value;
  }

  /** The token was rejected (401): forget it so the next call gets a new one. */
  invalidate(): void {
    this.token = null;
    localStorage.removeItem(TOKEN_KEY);
  }

  /** Withdraws the app's access to Drive (the user can grant it again by connecting). */
  async revoke(): Promise<void> {
    const t = this.token?.value;
    this.invalidate();
    if (t) {
      // no-cors: the revoke endpoint needs no answer read back, and the Android WebView origin is not on its CORS list.
      await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', mode: 'no-cors', body: new URLSearchParams({ token: t }) })
        .catch(() => undefined);
    }
  }
}

function readToken(): Token | null {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as Token | null;
    return t && typeof t.value === 'string' && typeof t.expiresAt === 'number' ? t : null;
  } catch {
    return null;
  }
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Nie udało się wczytać logowania Google (brak internetu?)'));
    document.head.appendChild(s);
  });
}
