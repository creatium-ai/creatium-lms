import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { setTimeout as after } from 'node:timers/promises';
import { guardUnloads } from '../unload.mjs';

/** Longer than the answers to one quit take. */
const QUIT_IS_OVER_MS = 600;

function eventFor(target, name) {
  const event = {
    prevented: false,
    preventDefault() {
      this.prevented = true;
    },
  };
  target.emit(name, event);
  return event.prevented;
}

function fixture(answer) {
  const app = new EventEmitter();
  const prompts = [];
  const guard = guardUnloads(app, {
    showMessageBoxSync(win, options) {
      prompts.push({ win, options });
      return answer();
    },
  });
  const window = () => ({ webContents: new EventEmitter() });
  const site = window();
  guard.watch(site);
  const child = (parent) => {
    const win = window();
    parent.webContents.emit('did-create-window', win);
    return win;
  };
  const lesson = child(site);
  const nested = child(lesson);
  const unload = (win) => eventFor(win.webContents, 'will-prevent-unload');
  const quit = () => !eventFor(app, 'before-quit');
  return { site, lesson, nested, quit, unload, prompts, isQuitting: guard.isQuitting };
}

for (const [choice, answer] of [
  ['Stay', 0],
  ['Leave', 1],
]) {
  for (const [action, target] of [
    ['Close', 'site'],
    ['Reload', 'lesson'],
    ['Quit', 'nested'],
  ]) {
    test(`${action}: ${choice} on the ${target} window`, () => {
      const f = fixture(() => answer);
      if (action === 'Quit') {
        assert.equal(f.quit(), true);
        assert.equal(f.isQuitting(), true);
      }
      assert.equal(f.unload(f[target]), choice === 'Leave');
      assert.equal(f.isQuitting(), action === 'Quit' && choice === 'Leave');
      assert.equal(f.prompts.length, 1);
      assert.equal(f.prompts[0].win, f[target]);
      assert.deepEqual(f.prompts[0].options, {
        type: 'question',
        message: 'Leave this page?',
        detail: 'Changes you made may not be saved.',
        buttons: ['Stay', 'Leave'],
        defaultId: 0,
        cancelId: 0,
      });
    });
  }
}

test('a cancelled quit restores normal closing and a later quit can proceed', async () => {
  const answers = [0, 1, 1];
  const f = fixture(() => answers.shift());
  f.quit();
  assert.equal(f.unload(f.lesson), false);
  assert.equal(f.isQuitting(), false);
  await after(QUIT_IS_OVER_MS);
  assert.equal(f.unload(f.site), true);
  assert.equal(f.isQuitting(), false);
  f.quit();
  assert.equal(f.unload(f.lesson), true);
  assert.equal(f.isQuitting(), true);
});

test('one Stay answers for every window of that quit, and not for the next quit', () => {
  const f = fixture(() => 0);
  f.quit();
  assert.equal(f.unload(f.site), false);
  assert.equal(f.unload(f.lesson), false);
  assert.equal(f.prompts.length, 1);
  f.quit();
  assert.equal(f.unload(f.lesson), false);
  assert.equal(f.prompts.length, 2);
});

test('another blocked window during the dialog stays put and cancels the quit', () => {
  let second;
  const f = fixture(() => {
    second = f.unload(f.nested);
    return 1;
  });
  f.quit();
  assert.equal(f.unload(f.site), false);
  assert.equal(second, false);
  assert.equal(f.prompts.length, 1);
  assert.equal(f.isQuitting(), false);
});

test('rejects a reentrant Quit while asking about a reload', () => {
  let allowed;
  const f = fixture(() => {
    allowed = f.quit();
    return 0;
  });
  assert.equal(f.unload(f.site), false);
  assert.equal(allowed, false);
  assert.equal(f.isQuitting(), false);
});

test('a failed prompt keeps changes and does not block the next question', async () => {
  const f = fixture(() => {
    if (f.prompts.length === 1) {
      throw new Error('no dialog available');
    }
    return 1;
  });
  f.quit();
  assert.equal(f.unload(f.lesson), false);
  assert.equal(f.isQuitting(), false);
  await after(QUIT_IS_OVER_MS);
  assert.equal(f.unload(f.lesson), true);
});
