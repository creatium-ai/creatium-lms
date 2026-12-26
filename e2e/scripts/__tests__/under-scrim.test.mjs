// The page under a dialog's scrim is not judged by size. Everything a press can get to is.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { isUnderScrim } from '../../helpers/under-bar.ts';

const part = (matches = false) => ({ matches: () => matches });
const scrim = part(true);
const other = part();

function button(box = { left: 0, right: 30, top: 100, bottom: 140 }) {
  const control = {
    ...part(),
    getBoundingClientRect: () => box,
    contains: (found) => found === control,
  };
  return control;
}

/** `at` gives what lies at a point of a window of 320 by 640, the front first. */
function page(at) {
  globalThis.window = { innerWidth: 320, innerHeight: 640 };
  globalThis.document = { elementsFromPoint: at };
}

afterEach(() => {
  delete globalThis.window;
  delete globalThis.document;
});

test('a control under the scrim is out of reach, also where the dialog covers it too', () => {
  const control = button();
  page((_x, y) => (y > 120 ? [other, scrim, control] : [scrim, control]));
  assert.equal(isUnderScrim(control), true);
});

test('a control over the scrim is judged, whatever else covers it', () => {
  const control = button();
  page(() => [other, control, scrim]);
  assert.equal(isUnderScrim(control), false);
});

test('with no scrim, a covered control is judged', () => {
  const control = button();
  page(() => [other, control]);
  assert.equal(isUnderScrim(control), false);
});

test('so is one that shows at no point, such as one scrolled out of a menu', () => {
  page(() => [scrim, other]);
  assert.equal(isUnderScrim(button()), false);
});

test('and one the scrim covers only in part', () => {
  const control = button();
  page((x) => (x < 5 ? [control] : [scrim, control]));
  assert.equal(isUnderScrim(control), false);
});

test('a control half out of the window is looked at where it is in it', () => {
  const control = button({ left: 300, right: 400, top: 600, bottom: 700 });
  const asked = [];
  page((x, y) => {
    asked.push([x, y]);
    return [scrim, control];
  });
  assert.equal(isUnderScrim(control), true);
  assert.ok(asked.every(([x, y]) => x < 320 && y < 640));
});
