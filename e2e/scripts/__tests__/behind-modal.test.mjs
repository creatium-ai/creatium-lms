// A page behind an open modal is not judged by size. Everything a press can still reach is.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { isBehindModal } from '../../helpers/under-bar.ts';

const box = { left: 0, right: 30, top: 100, bottom: 140 };
const button = () => {
  const control = { getBoundingClientRect: () => box, contains: (found) => found === control };
  return control;
};
const modalWith = (...inside) => ({ contains: (found) => inside.includes(found) });

/** `modals` as they stand in the page, and what is in front at a point. */
function page(modals, inFront) {
  globalThis.document = { querySelectorAll: () => modals, elementFromPoint: inFront };
}

afterEach(() => {
  delete globalThis.document;
});

const scrim = {};

test('a control of the page behind an open modal is out of reach', () => {
  page([modalWith()], () => scrim);
  assert.equal(isBehindModal(button()), true);
});

test('with no modal open, a covered control is still judged', () => {
  page([], () => scrim);
  assert.equal(isBehindModal(button()), false);
});

test('a control inside the modal is judged, covered or not', () => {
  const control = button();
  page([modalWith(control)], () => scrim);
  assert.equal(isBehindModal(control), false);
});

test('a control the modal leaves open to a press is judged, also when only its edge shows', () => {
  const control = button();
  page([modalWith()], (_x, y) => (y > 130 ? control : scrim));
  assert.equal(isBehindModal(control), false);
});

test('of two open modals, only the front one is judged', () => {
  const [below, front] = [button(), button()];
  page([modalWith(below), modalWith(front)], () => scrim);
  assert.equal(isBehindModal(below), true);
  assert.equal(isBehindModal(front), false);
});
