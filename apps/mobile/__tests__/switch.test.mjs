import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { mountPage } from './page.mjs';

const origin = 'https://learn.example';
const url = origin + '/learner';
const color = 'rgb(25,34,45)';
const site = { address: origin + '/bay', color: '#334455' };

function home(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const render = mountPage(site, { change: assert.fail, save() {} });
  const page = render();
  let script;
  page.view.current = { injectJavaScript: (value) => (script = value) };
  assert.equal(page.position, undefined);
  assert.equal(script, undefined);
  page.loaded({ url, title: 'Home' });
  assert.equal(render().position, undefined);
  return { script, render, position: () => render().position };
}

function box(left, right = left + 44, top = 14) {
  const rect = { left, right, width: right - left, top, bottom: top + 44, height: 44 };
  return { getBoundingClientRect: () => rect, matches: () => false };
}

function measure(view, end, controls) {
  const logo = box(20, end);
  const header = {
    ...box(20, 370),
    parentElement: {},
    querySelector: () => logo,
    querySelectorAll: () => [logo, box(20, 370, 680), ...controls],
  };
  const replace = (reply) => assert.equal(view.render().headerAnswer(reply), true);
  const window = { innerWidth: 390, addEventListener: (_, fn) => (window.resize = fn) };
  class Observer {
    constructor(fn) {
      this.notify = fn;
    }
    observe() {}
    disconnect() {}
  }
  class MutationObserver extends Observer {
    observe() {
      window.changed = this.notify;
    }
  }
  runInNewContext(view.script, {
    window,
    location: { origin, replace },
    document: { querySelector: () => header },
    getComputedStyle: () => ({ backgroundColor: 'rgb(25, 34, 45)' }),
    ResizeObserver: Observer,
    MutationObserver,
  });
  return window;
}

test('one account control leaves space for the switch and both margins', (t) => {
  const view = home(t);
  measure(view, 274, [box(330)]);
  assert.equal(view.position().right, 68);
  assert.ok(!view.position().row);
});

test('three controls use the leftmost edge after a bell appears and rotation', (t) => {
  const view = home(t);
  const controls = [box(330), box(282)];
  const phone = measure(view, 110, controls);
  assert.equal(view.position().right, 116);
  controls.push(box(234));
  phone.changed();
  assert.equal(view.position().right, 164);
  phone.innerWidth = 430;
  phone.resize();
  assert.equal(view.position().right, 204);
});

test('a gap one pixel too small uses a row in the page color', (t) => {
  const view = home(t);
  measure(view, 275, [box(330)]);
  assert.equal(view.position().row, true);
  assert.equal(view.position().color, color);
});

test('no answer leaves the switch hidden until the timeout', (t) => {
  const view = home(t);
  t.mock.timers.tick(499);
  assert.equal(view.position(), undefined);
  t.mock.timers.tick(1);
  assert.equal(view.position().row, true);
});

test('a reply from the last load cannot place the switch on a new page', (t) => {
  const view = home(t);
  const prefix = view.script.match(/lms-check:\/\/header\/\d+\//)[0];
  view.render().setShown();
  assert.equal(view.render().headerAnswer(prefix + '68/' + color), false);
  t.mock.timers.tick(1000);
  assert.equal(view.position(), undefined);
});

test('bad replies cannot set the offset or color', (t) => {
  const view = home(t);
  const prefix = view.script.match(/lms-check:\/\/header\/\d+\//)[0];
  for (const bad of ['1e2/' + color, '68/rgb(256,2,3)', '68/red', '350/' + color]) {
    assert.equal(view.render().headerAnswer(prefix + bad), true);
    assert.equal(view.position().row, true);
    assert.equal(view.position().color, undefined);
  }
});
