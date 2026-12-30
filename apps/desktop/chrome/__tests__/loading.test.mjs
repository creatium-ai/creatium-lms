import assert from 'node:assert/strict';
import test from 'node:test';

function element(id = '') {
  return {
    id,
    hidden: false,
    textContent: '',
    classList: { toggle() {} },
    style: { setProperty() {} },
    getAttribute: () => '',
    setAttribute() {},
    toggleAttribute() {},
    querySelector: () => element(),
  };
}

// The bar's page script needs only a handful of elements, each found by one selector.
async function openBar(t) {
  const found = new Map();
  const find = (selector) => {
    if (!found.has(selector)) {
      found.set(selector, element(selector));
    }
    return found.get(selector);
  };
  /** @type {(state: object) => void} */
  let render = () => assert.fail('The page did not subscribe');
  Object.assign(globalThis, {
    document: {
      body: element(),
      images: [],
      querySelector: find,
      querySelectorAll: () => [],
      getElementById: (id) => find('#' + id),
    },
    window: { bar: { subscribe: (run) => (render = run) } },
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'document');
    Reflect.deleteProperty(globalThis, 'window');
  });
  await import('../bar.js');
  return { find, render };
}

test('the moving line shows only while the first page loads', async (t) => {
  const { find, render } = await openBar(t);
  render({ phase: 'loading' });
  assert.equal(find('hr').hidden, false);
  assert.equal(find('h1').textContent, 'Loading…');
  assert.equal(find('#retry').hidden, true);

  render({ phase: 'loading', company: 'Art school' });
  assert.equal(find('hr').hidden, false, 'a known name does not end the wait');
  assert.equal(find('h1').textContent, 'Art school');

  for (const phase of ['offline', 'error']) {
    render({ phase, company: 'Art school', message: 'No page' });
    assert.equal(find('hr').hidden, true);
    assert.equal(find('#retry').hidden, false);
  }

  render({ phase: 'loading', company: 'Art school' });
  assert.equal(find('hr').hidden, false, 'trying again shows it again');

  render({ phase: 'ready', company: 'Art school' });
  assert.equal(find('hr').hidden, true);
  assert.equal(find('main').hidden, true);
});
