// Looking at a control scrolls the page for a moment. The rest of a journey must not see that.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { isFreeOnceScrolled } from '../../helpers/under-bar.ts';

const SMALLEST = 24;
const SIZE = 30;
/** Where `scrollIntoView` takes everything that scrolls, in this small stand-in for a page. */
const MOVED = 500;

/** A part of the page that scrolls by itself, standing where the test's reader left it. */
const scroller = (parentElement, scrollLeft, scrollTop) => ({
  parentElement,
  scrollLeft,
  scrollTop,
  scrollTo({ left, top }) {
    Object.assign(this, { scrollLeft: left, scrollTop: top });
  },
});

/** A control inside `parentElement`, on a page whose window stands at `scrollY`. */
function onPage(parentElement, { scrollY = 0, covered = false } = {}) {
  const window = { scrollX: 0, scrollY };
  window.scrollTo = ({ left, top }) => Object.assign(window, { scrollX: left, scrollY: top });
  const control = {
    parentElement,
    scrollIntoView() {
      for (let box = parentElement; box !== null; box = box.parentElement) {
        Object.assign(box, { scrollLeft: MOVED, scrollTop: MOVED });
      }
      window.scrollY = MOVED;
    },
    getBoundingClientRect: () => ({
      left: 0,
      right: SIZE,
      top: 0,
      bottom: SIZE,
      width: SIZE,
      height: SIZE,
    }),
    contains: (found) => found === control,
  };
  const document = { elementFromPoint: () => (covered ? null : control) };
  Object.assign(globalThis, { window, document });
  return control;
}

afterEach(() => {
  delete globalThis.window;
  delete globalThis.document;
});

const placeOf = ({ scrollLeft, scrollTop }) => ({ scrollLeft, scrollTop });

test('a box that scrolls by itself is put back where it stood, both ways', () => {
  const table = scroller(null, 120, 40);
  assert.equal(isFreeOnceScrolled(onPage(table), SMALLEST), true);
  assert.deepEqual(placeOf(table), { scrollLeft: 120, scrollTop: 40 });
});

test('so is every box around it, however many there are', () => {
  const panel = scroller(null, 0, 75);
  const plain = scroller(panel, 0, 0);
  const table = scroller(plain, 200, 0);
  isFreeOnceScrolled(onPage(table), SMALLEST);
  assert.deepEqual([table, plain, panel].map(placeOf), [
    { scrollLeft: 200, scrollTop: 0 },
    { scrollLeft: 0, scrollTop: 0 },
    { scrollLeft: 0, scrollTop: 75 },
  ]);
});

test('the window is put back too, also when something covers the control', () => {
  const table = scroller(null, 0, 40);
  const control = onPage(table, { scrollY: 310, covered: true });
  assert.equal(isFreeOnceScrolled(control, SMALLEST), false);
  assert.equal(globalThis.window.scrollY, 310);
  assert.equal(table.scrollTop, 40);
});
