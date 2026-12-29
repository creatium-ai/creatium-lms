import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { URL } from 'node:url';
import { runInNewContext } from 'node:vm';

function elements() {
  const nodes = new Map();
  function node(id) {
    if (!nodes.has(id)) {
      nodes.set(id, {
        hidden: id === 'home',
        classList: { remove() {} },
        addEventListener() {},
        querySelector: node,
        replaceChildren() {
          this.empty = true;
        },
        close() {
          this.open = false;
        },
      });
    }
    return nodes.get(id);
  }
  return { getElementById: node, querySelector: node };
}

async function render(file, window) {
  const document = elements();
  const script = readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
  // Neither course dates nor covers are used in the switched view.
  runInNewContext(script.replace(/^import .*;$/gm, ''), { document, window });
  await setImmediate();
  const node = document.getElementById;
  assert.equal(node('home').hidden, false);
  assert.equal(node('home').textContent, 'Open First school');
  node('home').onclick();
  return node;
}

const read = async () => ({ name: 'First school', away: true });

test("belongs to the app's own company", async () => {
  let opened = false;
  const today = { list: read, onRefresh() {}, home: () => (opened = true) };
  const node = await render('today/today.js', { today });
  assert.equal(node('status').textContent, 'Today is for First school.');
  assert.equal(node('courses').empty, true);
  assert.equal(node('empty').hidden, true);
  assert.equal(opened, true);
});

test("belongs to the app's own company", async () => {
  let opened = false;
  const reminders = { read, home: () => (opened = true) };
  const node = await render('reminders/settings.js', { reminders });
  assert.equal(node('address').textContent, 'Reminders are for First school.');
  assert.equal(node('form').hidden, true);
  assert.equal(opened, true);
});
