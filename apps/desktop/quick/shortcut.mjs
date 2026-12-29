import { openSettings } from '../settings-file.mjs';

export const DEFAULT = 'CommandOrControl+Shift+L';
export function valid(key) {
  return typeof key === 'string' && /^CommandOrControl\+(Shift|Alt)\+[A-Z0-9]$/.test(key);
}

export function openShortcut(file) {
  return openSettings(file, (key) => (key === null || valid(key) ? key : DEFAULT));
}

// Keep a working binding until we know both registration and saving succeeded.
export class Shortcut {
  key = null;
  constructor(api, show, save) {
    this.api = api;
    this.show = show;
    this.save = save;
  }
  #register(key) {
    if (!key || key === this.key) {
      return '';
    }
    try {
      return this.api.register(key, this.show) ? '' : 'That shortcut is in use. Choose another.';
    } catch {
      return 'That shortcut is unavailable. Choose another.';
    }
  }

  set(key, persist) {
    if (key !== null && !valid(key)) {
      return 'Choose a letter or number.';
    }
    const changed = key !== this.key;
    const issue = this.#register(key);
    if (issue) {
      return issue;
    }
    try {
      if (persist !== false) {
        this.save(key);
      }
    } catch {
      if (changed && key) {
        this.api.unregister(key);
      }
      return 'Could not save your shortcut. Try again.';
    }
    if (changed && this.key) {
      this.api.unregister(this.key);
    }
    this.key = key;
    return '';
  }
}

export class Latest {
  #turn = 0;
  clear() {
    this.#turn += 1;
    this.answer = null;
  }
  async run(request) {
    this.clear();
    const turn = this.#turn;
    const result = await request();
    if (turn !== this.#turn) {
      return undefined;
    }
    this.answer = result;
    return result;
  }
}

export function savedHome(data) {
  return data?.id && !data.signedOut ? { rows: [{ title: 'Open' }] } : null;
}
