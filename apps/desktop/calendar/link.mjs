/* global location, localStorage, fetch, AbortSignal */
import { webUrl } from '../address.mjs';

// Isolated world in the signed-in learner's main frame. The write uses the same
// optimistic replacement check as the learner settings page.
async function request(origin, company, replaces) {
  const { id, title } = company;
  const matches = () =>
    location.origin === origin &&
    id === localStorage.getItem('lms_open') &&
    title === globalThis.document.title;
  if (!id || !matches()) {
    return { error: 'window' };
  }
  const write = replaces !== undefined;
  const response = await fetch('/learner-api/me/calendar-link?lms=' + id, {
    method: write ? 'POST' : 'GET',
    mode: 'same-origin',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
    },
    body: write ? JSON.stringify({ replaces }) : undefined,
  });
  if ([401, 403].includes(response.status)) {
    return { error: 'auth' };
  }
  if (!response.ok) {
    return { error: 'failed' };
  }
  const { since, url } = await response.json();
  if (!matches()) {
    return { error: 'window' };
  }
  return { id, since, url };
}

export function learner(page, origin, company, current) {
  return async (id, replaces) => {
    if ((id && id !== company.id) || !(await current())) {
      return { error: 'window' };
    }
    const args = [origin, company, replaces].map((value) => JSON.stringify(value) ?? 'undefined');
    const code = '(' + request.toString() + ')(' + args.join(',') + ')';
    const result = await page.executeJavaScriptInIsolatedWorld(1003, [{ code }]);
    if (!(await current())) {
      return { error: 'window' };
    }
    return result;
  };
}

function validLink(origin, address) {
  const url = webUrl(address);
  return (
    url &&
    url.origin === origin &&
    !url.search &&
    !url.hash &&
    /^\/learner-api\/calendar\/[\w-]{43}\.ics$/.test(url.pathname)
  );
}

function validStamp(value) {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

// The link lives only for this dialog. Neither the URL nor a thrown value ever
// crosses the bridge. Copy only after an explicit click and a fresh access check.
export class Subscription {
  #url;
  #since;
  #id;
  #busy = false;
  #closed = false;
  constructor(origin, call, copy) {
    this.origin = origin;
    this.call = call;
    this.copy = copy;
  }
  close() {
    this.#closed = true;
    this.#url = undefined;
  }
  async #read() {
    const data = await this.call(this.#id);
    if (data.error) {
      return data.error;
    }
    if (this.#closed || (this.#id && data.id !== this.#id)) {
      return 'auth';
    }
    if (data.since !== null && !validStamp(data.since)) {
      return 'failed';
    }
    this.#id = data.id;
    if (this.#since !== data.since) {
      this.#url = undefined;
    }
    this.#since = data.since;
    if (this.#url) {
      return 'ready';
    }
    return data.since ? 'existing' : 'new';
  }
  async #make() {
    const data = await this.call(this.#id, this.#since);
    if (data.error) {
      return data.error;
    }
    if (this.#closed || data.id !== this.#id) {
      return 'auth';
    }
    if (!validStamp(data.since) || !validLink(this.origin, data.url)) {
      return 'failed';
    }
    this.#url = data.url;
    this.#since = data.since;
    return 'ready';
  }
  async #perform(action, state) {
    if (action === 'copy' && state === 'ready') {
      this.copy(this.#url);
      return 'copied';
    }
    if (action === 'make' && state === 'new') {
      return this.#make();
    }
    if (action === 'replace' && this.#since) {
      return this.#make();
    }
    return 'failed';
  }

  async act(action) {
    if (this.#busy || this.#closed) {
      return 'failed';
    }
    this.#busy = true;
    try {
      const previous = this.#since;
      const state = await this.#read();
      if (action === 'read' || state === 'auth' || state === 'failed' || state === 'window') {
        return state;
      }
      if (previous !== this.#since || this.#closed) {
        return 'changed';
      }
      return await this.#perform(action, state);
    } catch {
      return 'failed';
    } finally {
      this.#busy = false;
    }
  }
}
