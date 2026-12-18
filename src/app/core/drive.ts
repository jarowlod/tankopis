const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

export interface DriveFile {
  id: string;
  name: string;
}

export class DriveError extends Error {
  constructor(readonly status: number, detail: string) {
    super(`Google Drive: błąd ${status}${detail ? ` (${detail})` : ''}`);
  }
}

/**
 * Minimal Google Drive v3 REST client for the hidden app folder (appDataFolder, scope drive.appdata).
 * Files there are visible only to this app, not in the user's Drive listing; the user can delete them in
 * Drive settings > Manage apps.
 */
export class DriveClient {
  constructor(
    private readonly token: () => Promise<string>,
    /** Called on 401: the token is dropped and the request is tried once more with a new one. */
    private readonly onUnauthorized: () => void,
  ) {}

  async listFiles(): Promise<DriveFile[]> {
    const out: DriveFile[] = [];
    let pageToken = '';
    do {
      const q = new URLSearchParams({ spaces: 'appDataFolder', fields: 'nextPageToken,files(id,name)', pageSize: '1000' });
      if (pageToken) q.set('pageToken', pageToken);
      const r = await (await this.call(`${API}/files?${q}`)).json() as { files: DriveFile[]; nextPageToken?: string };
      out.push(...r.files);
      pageToken = r.nextPageToken ?? '';
    } while (pageToken);
    return out;
  }

  async download(id: string): Promise<string> {
    return (await this.call(`${API}/files/${encodeURIComponent(id)}?alt=media`)).text();
  }

  /** New file in appDataFolder (multipart upload, up to 5 MB). */
  async create(name: string, content: string, mime: string): Promise<string> {
    const boundary = `tankopis-${crypto.randomUUID()}`;
    const meta = JSON.stringify({ name, parents: ['appDataFolder'], mimeType: mime });
    const body = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n`,
      `--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`, content, `\r\n--${boundary}--`,
    ]);
    const r = await this.call(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
      method: 'POST', body, headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    });
    return ((await r.json()) as { id: string }).id;
  }

  async update(id: string, content: string, mime: string): Promise<void> {
    await this.call(`${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media&fields=id`, {
      method: 'PATCH', body: content, headers: { 'Content-Type': mime },
    });
  }

  async remove(id: string): Promise<void> {
    await this.call(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' }, [404]);
  }

  /** E-mail of the signed-in account (about.get is allowed with the appdata scope). */
  async email(): Promise<string | null> {
    const r = await (await this.call(`${API}/about?fields=user(emailAddress)`)).json() as { user?: { emailAddress?: string } };
    return r.user?.emailAddress ?? null;
  }

  private async call(url: string, init: RequestInit = {}, okStatus: number[] = [], retried = false): Promise<Response> {
    const token = await this.token();
    const res = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } });
    if (res.status === 401 && !retried) {
      this.onUnauthorized();
      return this.call(url, init, okStatus, true);
    }
    if (!res.ok && !okStatus.includes(res.status)) {
      const detail = await res.json().then((b: { error?: { message?: string } }) => b.error?.message ?? '', () => '');
      throw new DriveError(res.status, detail);
    }
    return res;
  }
}
