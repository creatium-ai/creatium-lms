import timers from 'node:timers';
import { webUrl } from './address.mjs';

const signIn = '/auth/sign-in';
const limit = 10 * 60 * 1000;

function startsAuth(url, method) {
  if (url.pathname === signIn) {
    return method === 'GET' || method === 'POST';
  }
  return url.pathname === '/auth/sign-out' && method === 'POST';
}

function google(url) {
  return (
    url.pathname === '/auth/google' ||
    (url.pathname === signIn && url.searchParams.get('provider') === 'google')
  );
}

function googleHost(url) {
  return url.hostname.replace(/\.$/, '') === 'accounts.google.com';
}

// One attempt belongs to one window. Only a main-frame request can start it.
export class HostedAuth {
  #timer;
  #post;
  #form = false;
  #hostedUrl;

  constructor(origin, expired) {
    this.origin = origin;
    this.expired = expired;
  }

  reset() {
    timers.clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#post = undefined;
    this.#form = false;
    this.#hostedUrl = undefined;
  }

  isHosted(url) {
    return Boolean(this.#timer) && this.#hostedUrl === url;
  }

  /** @param {{ url: string, method?: string, initiatorOrigin?: string }} request */
  request({ url, method, initiatorOrigin }) {
    const target = webUrl(url);
    if (!target) {
      return false;
    }
    if (target.origin !== this.origin) {
      return Boolean(this.#hostedUrl) && !googleHost(target);
    }
    const returning = this.#hostedUrl;
    this.reset();
    if (
      !returning &&
      (!initiatorOrigin || initiatorOrigin === this.origin) &&
      startsAuth(target, method)
    ) {
      if (method === 'POST' && target.pathname === signIn) {
        this.#post = target.href;
      }
      this.#timer = timers.setTimeout(() => {
        this.reset();
        this.expired();
      }, limit);
    }
    return true;
  }

  // Email and password return an HTML form that submits itself to the sign-in server.
  committed(url, status) {
    this.#form = this.#post === url && status >= 200 && status < 300;
    this.#post = undefined;
    if (!this.#form && webUrl(url)?.origin === this.origin) {
      this.reset();
    }
  }

  navigation(url, redirect) {
    const target = webUrl(url);
    if (!target) {
      return 'blocked';
    }
    if (target.origin === this.origin) {
      return google(target) ? 'google' : 'inside';
    }
    if (!this.#hostedUrl && !this.#form && !(redirect && this.#timer)) {
      return 'browser';
    }
    if (googleHost(target)) {
      this.reset();
      return 'google';
    }
    this.#hostedUrl = target.href;
    this.#form = false;
    this.#post = undefined;
    return 'inside';
  }
}
