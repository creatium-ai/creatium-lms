import { runInNewContext } from 'node:vm';
import { URL } from 'node:url';
import { setImmediate } from 'node:timers/promises';
import { hooks } from './page.mjs';
import { load } from './render.mjs';
import { alerts } from '../src/alerts.ts';

export function mount(t, os, enabled, phone) {
  const react = hooks();
  const start = t.mock.fn(() => phone);
  const modules = {
    react,
    'react-native': { Platform: { OS: os } },
    'expo-constants': { default: { expoConfig: { extra: { alerts: enabled } } } },
    './androidAlerts': { start },
  };
  const { useAlerts } = load('useAlerts.ts', modules);
  function render(previous) {
    react.reset();
    return useAlerts({ previous });
  }
  return { render, start };
}

export const origin = 'https://learn.example.org';
export const site = { address: origin + '/harbor', name: 'Harbor Learning' };
export const learner = origin + '/learner';
export const token = 'test-phone';
export const fresh = 'test-phone-new';
export const tick = () => setImmediate();

function fakePage(calls) {
  return {
    querySelector: (selector) => selector.startsWith('main#'),
    createElement: () => ({
      append() {},
      submit() {
        calls.push('submit');
      },
    }),
    body: { append() {} },
  };
}

export function web(statuses = [], phone, address = site.address) {
  const calls = [];
  const opened = [];
  let sequence = 0;
  const device = {
    id: () => String(++sequence),
    permission: async () => true,
    key: async (at) => (at === new URL(address).origin ? 'test-key' : 'wrong-key'),
    token: async (renew) => (renew ? fresh : token),
    retire: async () => calls.push('retire'),
    forget: async () => calls.push('forget'),
  };
  const service = phone ?? alerts(device);
  const location = new URL(learner);
  location.assign = (url) => opened.push(url);
  const document = fakePage(calls);
  const window = {
    ReactNativeWebView: {
      postMessage(data) {
        view.answer({ url: origin, isTopFrame: true, data });
      },
    },
  };
  window.top = window;
  const fetch = async (_, { method, body }) => {
    calls.push([method, body && JSON.parse(body)]);
    const status = await (statuses.shift() ?? 200);
    const type = status === 'page' ? 'text/html' : 'application/json';
    const headers = new Map([['content-type', type]]);
    return status === 'page'
      ? { ok: true, status: 200, headers }
      : { ok: status < 300, status, headers };
  };
  const inject = (script) => runInNewContext(script, { window, fetch, document, location });
  const view = service.page(address, inject);
  async function show(url = learner) {
    location.href = url;
    view.show(url);
    await tick();
  }
  return { view, service, device, show, calls, opened, inject };
}
