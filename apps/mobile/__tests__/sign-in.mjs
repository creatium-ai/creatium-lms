import assert from 'node:assert/strict';
import { URL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { verification } from '../src/verify.ts';

export function signIn(site, url, returnTo = new URL(url).pathname) {
  const check = verification(site);
  const location = new URL(url);
  let match;
  const done = (result) => (match = result);
  location.replace = (reply) => check.answer(reply, url, done);
  const document = {
    querySelector(selector) {
      assert.match(selector, /form\[action="\/auth\/sign-in"\]\[method="post"\]/);
      assert.match(selector, /input\[type="hidden"\]\[name="returnTo"\]/);
      return returnTo && { value: returnTo };
    },
  };
  check.start(url, (script) => runInNewContext(script, { location, document }), done);
  return match;
}
