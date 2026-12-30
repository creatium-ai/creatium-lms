import assert from 'node:assert/strict';
import { matchesGlob } from 'node:path';
import { test } from 'node:test';
import {
  callsOf,
  jobsOf,
  permissionsOf,
  readWorkflow,
  runStep,
  titleOf,
  workflowNames,
} from './workflows.mjs';

const EVERY_FEW_HOURS = ['smoke', 'admin-otp', 'scim', 'saml', 'ldap', 'real-install'];
const DAILY = [
  'backup',
  'helm',
  'session-end',
  'https',
  'email-code',
  'forgot-password',
  'invite-client',
];
const SUITES = [...EVERY_FEW_HOURS, ...DAILY];
const files = (name) => callsOf(readWorkflow(name)).map(({ file }) => file);
const jobsText = (name) => Object.values(jobsOf(readWorkflow(name))).join('');
const triggers = (workflow) => workflow.split(/^(?:permissions|concurrency):/m)[0];

test('main runs six suites every few hours and all of them before a release', () => {
  assert.deepEqual(files('main-suites').sort(), [...EVERY_FEW_HOURS].sort());
  assert.deepEqual(files('release-suites').sort(), [...SUITES].sort());
});

test('no slow suite also starts by itself on main', () => {
  for (const suite of SUITES) {
    assert.doesNotMatch(triggers(readWorkflow(suite)), /^ {2}(push|schedule):/m, suite);
  }
});

test('a suite never cancels the one that another workflow called', () => {
  for (const suite of [...SUITES, 'upgrade']) {
    const workflow = readWorkflow(suite);
    assert.match(triggers(workflow), /^ {2}workflow_call:$/m, suite);
    // Called or not, a workflow keeps its own group, and github.workflow is the caller's name.
    assert.match(workflow, /^ {2}group: [\w-]+-\$\{\{ github\.workflow \}\}-/m, suite);
  }
});

// GitHub refuses to start the whole workflow otherwise.
test('every called suite gets the permissions it asks for, and no more', () => {
  for (const caller of workflowNames()) {
    for (const { file, permissions } of callsOf(readWorkflow(caller))) {
      assert.deepEqual(permissions, permissionsOf(readWorkflow(file)), `${caller} calls ${file}`);
      assert.doesNotMatch(jobsText(file), /^ {4}permissions:/m, `${file} has its own per job`);
    }
  }
});

// A called workflow gets no secrets, and says nothing about it.
test('no slow suite needs a secret', () => {
  for (const suite of [...SUITES, 'upgrade']) {
    assert.doesNotMatch(readWorkflow(suite), /\bsecrets\./, suite);
  }
});

// Anyone can read the artifacts. Playwright's error-context.md can hold what was typed.
test('a real install uploads its pictures and logs, but not a failed page as text', () => {
  const [, paths] = readWorkflow('real-install').match(/^ {10}path: \|\n((?: {12}.*\n)+)/m);
  const patterns = paths.trim().split(/\n\s*/);
  // As upload-artifact reads them: a folder is all that is in it, and the last match decides.
  const uploaded = (file) =>
    patterns.reduce((kept, pattern) => {
      const glob = pattern.replace(/^!/, '');
      const matches = matchesGlob(file, glob) || matchesGlob(file, `${glob}/**`);
      return matches ? glob === pattern : kept;
    }, false);
  const out = 'e2e/real-install/out';
  for (const file of ['servers.log', '01-home.png', 'results/a-test/trace.zip']) {
    assert.ok(uploaded(`${out}/${file}`), file);
  }
  for (const folder of ['a-test', 'a-test-retry1']) {
    assert.ok(!uploaded(`${out}/results/${folder}/error-context.md`), folder);
  }
});

test('the two workflows a release needs start at the same time, so on the same commit', () => {
  const [suites, upgrade] = ['release-suites', 'upgrade'].map(
    (name) => readWorkflow(name).match(/- cron: '(.*)'/)[1],
  );
  assert.equal(suites, upgrade);
});

const sha = '0123456789abcdef0123456789abcdef01234567';
const runsOf = (name) =>
  `repos/example/lms/actions/workflows/${name}.yml/runs?head_sha=${sha}&branch=main&status=success`;

function changed(event, main, release) {
  const answers = {};
  if (main !== undefined) {
    answers[runsOf('main-suites')] = { total_count: main };
  }
  if (release !== undefined) {
    answers[runsOf('release-suites')] = { total_count: release };
  }
  return runStep(readWorkflow('main-suites'), 'Skip a commit these suites already passed on', {
    env: { GITHUB_EVENT_NAME: event, GITHUB_SHA: sha },
    answers,
  });
}

test('a scheduled run skips a commit that already passed, and only that', () => {
  assert.equal(changed('schedule', 0, 0).outputs.run, 'true');
  assert.equal(changed('schedule', 2, 0).outputs.run, 'false');
  assert.equal(changed('schedule', 0, 1).outputs.run, 'false');
  assert.equal(changed('workflow_dispatch', 2, 1).outputs.run, 'true');
});

test('a scheduled run fails when GitHub does not say what passed', () => {
  const { status, outputs } = changed('schedule', 0);
  assert.notEqual(status, 0);
  assert.deepEqual(outputs, {});
});

test('nothing in the main suites runs without asking whether it has to', () => {
  for (const [job, text] of Object.entries(jobsOf(readWorkflow('main-suites')))) {
    if (job !== 'changed') {
      assert.match(text, /^ {4}if: needs\.changed\.outputs\.run == 'true'$/m, job);
    }
  }
});

const alerts = readWorkflow('scheduled-run-issues');

test('every workflow with a schedule is watched, by the name it has', () => {
  const watched = alerts.match(/^ {4}workflows: \[(.*)\]$/m)[1].split(', ');
  const scheduled = workflowNames()
    .map(readWorkflow)
    .filter((workflow) => /^ {2}schedule:$/m.test(triggers(workflow)));
  assert.deepEqual(watched.sort(), scheduled.map(titleOf).sort());
});

test('only the job that writes issues may write, and it may write nothing else', () => {
  assert.match(alerts, /^permissions: \{\}$/m);
  assert.deepEqual(permissionsOf(jobsOf(alerts).issue, '    '), ['issues: write']);
  assert.doesNotMatch(alerts, /actions\/checkout/);
});

const TITLE = 'Scheduled run does not pass: Main suites';
const LIST = 'repos/example/lms/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100';

const STEP = "Open, update or close the workflow's issue";

function issue(conclusion, open = [], owner = '') {
  const { status, calls, text } = runStep(alerts, STEP, {
    env: {
      TITLE,
      CONCLUSION: conclusion,
      COMMIT: sha,
      RUN_URL: 'https://example.test/runs/7',
      OWNER: owner,
    },
    answers: { [LIST]: open },
  });
  assert.equal(status, 0, text);
  assert.ok(calls[0].includes(LIST));
  return calls.slice(1).map((call) => call.filter((arg) => !/^(api|--silent|-f|-X)$/.test(arg)));
}

test('the first scheduled run that does not pass opens an issue with a link', () => {
  // A suite that runs out of time ends as cancelled.
  for (const conclusion of ['failure', 'cancelled', 'startup_failure']) {
    const [[endpoint, title, body], ...others] = issue(conclusion, [
      { number: 3, title: 'Scheduled run does not pass: Release suites' },
    ]);
    assert.deepEqual([endpoint, title], ['repos/example/lms/issues', `title=${TITLE}`]);
    assert.ok(body.includes(`\`${conclusion}\``) && body.includes('https://example.test/runs/7'));
    assert.doesNotMatch(body, /@/);
    assert.deepEqual(others, []);
  }
});

test('the issue goes to its owner, and still opens when GitHub refuses the owner', () => {
  const [assigned, ...others] = issue('failure', [], 'someone');
  assert.equal(assigned.at(-1), 'assignees[]=someone');
  assert.deepEqual(others, []);
  // The fake refuses the second one too, so the step fails here.
  const { calls } = runStep(alerts, STEP, {
    env: { TITLE, CONCLUSION: 'failure', COMMIT: sha, RUN_URL: 'x', OWNER: 'gone' },
    answers: { [LIST]: [], 'repos/example/lms/issues': 'HTTP 422' },
  });
  assert.deepEqual(
    calls.slice(1).map((call) => call.includes('assignees[]=gone')),
    [true, false],
  );
});

test('the next one comments on that issue and opens no other', () => {
  const calls = issue('failure', [
    { number: 9, title: 'Something else' },
    { number: 5, title: TITLE },
  ]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'repos/example/lms/issues/5/comments');
});

test('a green run closes the issue, and does nothing without one', () => {
  const calls = issue('success', [{ number: 5, title: TITLE }]);
  assert.equal(calls[0][0], 'repos/example/lms/issues/5/comments');
  assert.deepEqual(calls[1], [
    'PATCH',
    'repos/example/lms/issues/5',
    'state=closed',
    'state_reason=completed',
  ]);
  assert.deepEqual(issue('success'), []);
});
