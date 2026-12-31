import type { alertBridge } from './alertBridge.ts';

export type Device = {
  id: () => string;
  permission: (current: () => boolean) => Promise<boolean>;
  key: (origin: string) => Promise<string>;
  token: (renew: boolean) => Promise<string>;
  retire: () => Promise<void>;
  forget: () => Promise<void>;
};

type Bridge = ReturnType<typeof alertBridge>;
type Current = () => boolean;

// The signed-in pages. The script also looks for their main part before it sends anything.
const signedInPath =
  /^\/(learner|admin|courses|coach|skills|analytics|connections|settings|play)(\/|$)/;

export const signedIn = (page: URL) => signedInPath.test(page.pathname);

const ok = (status: number) => status >= 200 && status < 300;

export class Registration {
  private device: Device;
  private bridge: Bridge;
  private token?: string;
  private changed?: string;
  private registered = false;
  private stopped = false;
  private generation = 0;
  private reading = false;

  constructor(device: Device, bridge: Bridge) {
    this.device = device;
    this.bridge = bridge;
  }

  private async allowed(page: URL, current: Current) {
    if (this.token) {
      return true;
    }
    const status = await this.bridge.request(page, { method: 'GET' });
    if (!current()) {
      return false;
    }
    this.stopped = status === 404;
    if (!ok(status)) {
      return false;
    }
    const granted = await this.device.permission(current);
    // After a "no", ask the server again only when the app starts again.
    this.stopped = !granted && current();
    return granted;
  }

  private async readToken(renew: boolean) {
    // Expo repeats the result of a token read through the change listener.
    this.reading = true;
    try {
      return await this.device.token(renew);
    } finally {
      this.reading = false;
    }
  }

  private async register(page: URL, current: Current) {
    if (!(await this.allowed(page, current)) || !current()) {
      return;
    }
    const key = await this.device.key(page.origin);
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    for (const renew of [false, true]) {
      if (!current()) {
        return;
      }
      const token = renew || !this.changed ? await this.readToken(renew) : this.changed;
      if (!current() || !token) {
        return;
      }
      this.token = token;
      this.changed = undefined;
      this.registered = false;
      const body = { key, timeZone, platform: 'android' as const, token };
      const status = await this.bridge.request(page, { method: 'PUT', body });
      if (status !== 409) {
        // Without an answer the server may have it or not, so the next page sends it again.
        this.registered = ok(status);
        return;
      }
    }
  }

  /** Someone may sign in now, and this phone may still be registered for the person before. */
  signedOut() {
    this.registered = false;
  }

  start(page: URL) {
    if (this.stopped || (this.registered && !this.changed) || !signedIn(page)) {
      return;
    }
    const attempt = ++this.generation;
    void this.register(page, () => attempt === this.generation).catch(() => {});
  }

  change(token: string, page?: URL) {
    if (this.reading || !this.token || token === this.token) {
      return;
    }
    this.changed = token;
    if (page) {
      this.start(page);
    }
  }

  pause() {
    this.generation++;
    this.bridge.cancel();
  }

  private async removeToken(page: URL, token: string) {
    const status = await this.bridge.request(page, { method: 'DELETE', body: { token } });
    if (!ok(status) && status !== 404) {
      // The server may still have this phone. A token that no longer works ends its alerts too.
      void this.device.retire().catch(() => {});
    }
  }

  remove(page: URL) {
    this.pause();
    this.stopped = false;
    this.registered = false;
    this.changed = undefined;
    const token = this.token;
    this.token = undefined;
    if (token) {
      return this.removeToken(page, token);
    }
    // The app may have registered this phone before it was started again.
    void this.device.forget().catch(() => {});
  }
}
