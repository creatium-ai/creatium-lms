import type { alertBridge } from './alertBridge.ts';

export type Device = {
  id: () => string;
  permission: (current: () => boolean) => Promise<boolean>;
  key: () => Promise<string>;
  token: (renew: boolean) => Promise<string>;
};

type Bridge = ReturnType<typeof alertBridge>;
type Current = () => boolean;

export class Registration {
  private device: Device;
  private bridge: Bridge;
  private token?: string;
  private changed?: string;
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
    if (status < 200 || status >= 300) {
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
    const key = await this.device.key();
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
      const body = { key, timeZone, platform: 'android' as const, token };
      const status = await this.bridge.request(page, { method: 'PUT', body });
      if (status !== 409) {
        return;
      }
    }
  }

  start(page: URL) {
    if (
      this.stopped ||
      (this.token && !this.changed) ||
      !/^\/(learner|admin)(\/|$)/.test(page.pathname)
    ) {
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

  remove(page: URL) {
    this.pause();
    this.stopped = false;
    this.changed = undefined;
    const token = this.token;
    this.token = undefined;
    if (token) {
      return this.bridge.request(page, { method: 'DELETE', body: { token } });
    }
  }
}
