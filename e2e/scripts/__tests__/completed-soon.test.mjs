// The seconds a real install says count from the server's answer, however long the click takes.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { afterEach, mock, test } from 'node:test';
import { setImmediate } from 'node:timers';
import { secondsUntilCompleted } from '../../real-install/parts/completed-soon.ts';

const TO_SECONDS = 1000;

/** A clock that jumps from one thing that is due to the next. */
function fakeClock() {
  let now = 0;
  const due = [];
  mock.method(performance, 'now', () => now * TO_SECONDS);
  mock.method(Date, 'now', () => now * TO_SECONDS);
  const at = (second) => new Promise((resolve) => due.push({ second, resolve }));
  const run = async () => {
    while (due.length > 0) {
      due.sort((a, b) => a.second - b.second);
      const next = due.shift();
      now = Math.max(now, next.second);
      next.resolve();
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
  return { at, run, now: () => now };
}

const answerTo = (verb, status = 200) => ({
  request: () => ({
    method: () => 'POST',
    url: () => 'http://localhost:4000/xapi/statements',
    postData: () => JSON.stringify({ verb: { id: `http://adlnet.gov/expapi/verbs/${verb}` } }),
  }),
  ok: () => status < 300,
  status: () => status,
});

/** A stand-in for the page: the second at which each answer comes, and the course is completed. */
function pageOn({ at, now }, { answers, shownAt }) {
  return {
    async waitForResponse(isIt) {
      for (const [second, answer] of answers) {
        await at(second);
        if (isIt(answer)) {
          return answer;
        }
      }
      throw new Error('no such answer');
    },
    completed: {
      async waitFor({ timeout }) {
        const last = now() + timeout / TO_SECONDS;
        await at(Math.min(shownAt, last));
        if (shownAt > last) {
          throw new Error('not shown in time');
        }
      },
    },
  };
}

async function measured({ answers = [[0, answerTo('completed')]], shownAt, click }) {
  const clock = fakeClock();
  const page = pageOn(clock, { answers, shownAt });
  const seconds = secondsUntilCompleted(page, page.completed, () => click(clock));
  const outcome = seconds.then(
    (value) => ({ value }),
    (error) => ({ error: error.message }),
  );
  await clock.run();
  return outcome;
}

const slowClick = ({ at }) => at(2);

afterEach(() => mock.restoreAll());

test('a completion 14 s after the answer is 14.0, though the click took 2 s', async () => {
  assert.deepEqual(await measured({ shownAt: 14, click: slowClick }), { value: '14.0' });
});

test('a completion 16 s after the answer is too late, though the click took 2 s', async () => {
  const outcome = await measured({ shownAt: 16, click: slowClick });
  assert.deepEqual(outcome, { error: 'not shown in time' });
});

test('only the answer to "completed" starts the clock', async () => {
  const answers = [
    [0, answerTo('initialized')],
    [3, answerTo('completed')],
  ];
  assert.deepEqual(await measured({ answers, shownAt: 8, click: slowClick }), { value: '5.0' });
});

test('a click that fails is what the test hears of, and nothing else fails unheard', async () => {
  const click = async () => {
    throw new Error('no button');
  };
  const answers = [[30, answerTo('initialized')]];
  assert.deepEqual(await measured({ answers, shownAt: 40, click }), { error: 'no button' });
});

test('a refused save is no completion', async () => {
  const outcome = await measured({
    answers: [[0, answerTo('completed', 403)]],
    shownAt: 1,
    click: slowClick,
  });
  assert.match(outcome.error, /403/);
});
