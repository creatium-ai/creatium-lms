import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { SUITES } from '../plan-suites.mjs';
import {
  callsOf,
  conditionOf,
  evaluate,
  jobsOf,
  permissionsOf,
  readWorkflow,
  runStep,
  titleOf,
} from './workflows.mjs';

const gate = readWorkflow('pr-gate');
const jobs = jobsOf(gate);
const suites = Object.keys(SUITES);
const LABEL = 'ready-to-merge';
const head = 'a'.repeat(40);

/** A pull request event as the workflow sees it. */
const event = (
  action,
  { label, labels = label ? [label] : [], base = 'main', number = 7 } = {},
) => ({
  event_name: 'pull_request',
  run_id: 42,
  workflow: titleOf(gate),
  ref: `refs/pull/${number}/merge`,
  event: {
    action,
    label: label && { name: label },
    pull_request: {
      number,
      labels: labels.map((name) => ({ name })),
      base: { ref: base, sha: 'base' },
      head: { sha: head },
    },
  },
});
const starts = (job, github) => Boolean(evaluate(conditionOf(jobs[job]), { github, needs: {} }));
const group = (workflow, github) =>
  workflow
    .match(/^ {2}group: (?:>-\n)?(.*(?:\n {4}.*)*)$/m)[1]
    .replace(/\n? {4}/g, ' ')
    .trim()
    .replace(/\$\{\{.*?\}\}/g, (expression) => evaluate(expression, { github }));

test('the plan, the jobs and the report know the same suites', () => {
  assert.deepEqual(
    callsOf(gate).map(({ job, file }) => [job, file]),
    suites.map((suite) => [suite, suite]),
  );
  const outputs = [
    ...jobs.plan.matchAll(/^ {6}([\w-]+): \$\{\{ steps\.plan\.outputs\.(.*) \}\}$/gm),
  ];
  assert.deepEqual(
    outputs.map(([, name, from]) => [name, from]),
    suites.map((name) => [name, name]),
  );
  const needed = jobs.report.match(/^ {4}needs:\n {6}\[\n([^\]]*)\]/m)[1];
  assert.deepEqual(needed.match(/[\w-]+/g), ['plan', ...suites]);
  for (const suite of suites) {
    assert.match(jobs[suite], /^ {4}needs: plan$/m);
    assert.equal(conditionOf(jobs[suite]).trim(), `needs.plan.outputs.${suite} == 'true'`);
  }
});

test('only the label starts the suites, and only on a pull request into main', () => {
  assert.ok(starts('plan', event('labeled', { label: LABEL })));
  assert.ok(!starts('plan', event('labeled', { label: 'bug', labels: ['bug', LABEL] })));
  assert.ok(!starts('plan', event('synchronize', { labels: [LABEL] })));
  assert.ok(!starts('plan', event('labeled', { label: LABEL, base: 'feat/other' })));
});

test('a push takes the label off, and it does not stay where the gate does not run', () => {
  assert.ok(starts('unlabel', event('synchronize', { labels: ['bug', LABEL] })));
  assert.ok(starts('unlabel', event('labeled', { label: LABEL, base: 'feat/other' })));
  assert.ok(!starts('unlabel', event('synchronize', { labels: ['bug'] })));
  assert.ok(!starts('unlabel', event('labeled', { label: LABEL })));
  assert.ok(!starts('unlabel', event('labeled', { label: 'bug', labels: ['bug', LABEL] })));
});

test('a push or the label again stops the running gate, another label or pull request does not', () => {
  const running = group(gate, event('labeled', { label: LABEL }));
  assert.match(gate, /^ {2}cancel-in-progress: true$/m);
  assert.equal(group(gate, event('synchronize', { labels: ['bug', LABEL] })), running);
  assert.notEqual(group(gate, event('labeled', { label: 'bug', labels: ['bug', LABEL] })), running);
  assert.notEqual(group(gate, event('labeled', { label: LABEL, number: 8 })), running);
});

test('a push before the label does not stop the gate, even when its run starts later', () => {
  const running = group(gate, event('labeled', { label: LABEL }));
  assert.notEqual(group(gate, event('synchronize', { labels: ['bug'] })), running);
});

test('a suite in the gate and the same suite by itself do not cancel each other', () => {
  const github = event('labeled', { label: LABEL });
  for (const suite of suites) {
    const workflow = readWorkflow(suite);
    const own = group(workflow, { ...github, workflow: titleOf(workflow) });
    assert.notEqual(group(workflow, github), own, suite);
    assert.notEqual(group(workflow, github), group(gate, github), suite);
  }
});

test('each job may do only what it does', () => {
  assert.match(gate, /^permissions: \{\}$/m);
  const allowed = (job) => permissionsOf(jobs[job], '    ');
  assert.deepEqual(allowed('unlabel'), ['pull-requests: write']);
  assert.deepEqual(allowed('plan'), ['contents: read', 'statuses: write']);
  assert.deepEqual(allowed('report'), ['statuses: write']);
});

test('nothing from the pull request is written into a script', () => {
  for (const job of ['unlabel', 'plan', 'report']) {
    const scripts = [...jobs[job].matchAll(/^ {8}run: \|\n((?: {10}.*\n|\n)+)/gm)];
    assert.ok(scripts.length > 0, job);
    assert.doesNotMatch(scripts.map(([, script]) => script).join(''), /\$\{\{/, job);
  }
});

test("the pull request's own code gets no token", () => {
  const [, step] = jobs.plan.split('- name: Choose the suites\n');
  assert.match(step, /node scripts\/plan-suites\.mjs/);
  assert.doesNotMatch(step, /token/i);
  assert.match(jobs.plan, /persist-credentials: false/);
});

test('the label may already be gone, but another refusal is an error', () => {
  const label = `repos/example/lms/issues/7/labels/${LABEL}`;
  const unlabel = (answers) => runStep(gate, 'Take the label off', { env: { PR: '7' }, answers });
  assert.deepEqual(unlabel({}).calls, [['api', '-X', 'DELETE', label]]);
  assert.equal(unlabel({}).status, 0);
  assert.equal(unlabel({ [label]: 'HTTP 404' }).status, 0);
  const refused = unlabel({ [label]: 'HTTP 403' });
  assert.equal(refused.status, 1);
  assert.match(refused.text, /HTTP 403/);
});

const statusesOf = (calls) =>
  calls
    .filter((call) => call.includes(`repos/example/lms/statuses/${head}`))
    .map((call) => {
      const fields = Object.fromEntries(
        call.filter((arg) => /^\w+=/.test(arg)).map((arg) => arg.split(/=(.*)/s).slice(0, 2)),
      );
      assert.equal(fields.context, 'merge-gate');
      assert.equal(fields.target_url, 'https://github.com/example/lms/actions/runs/42');
      assert.ok(fields.description.length <= 140);
      return [fields.state, fields.description];
    });

test('the status is pending while the suites run, so an older green one does not count', () => {
  const { calls } = runStep(gate, 'Set the merge-gate status to pending', { env: { HEAD: head } });
  assert.deepEqual(statusesOf(calls), [['pending', 'The slow suites are running']]);
});

// main moves on after the branch is cut, and GitHub tests the two merged.
const repo = mkdtempSync(join(tmpdir(), 'pr-gate-'));
after(() => rmSync(repo, { recursive: true, force: true }));
const git = (...args) =>
  execFileSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args],
    { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  ).trim();
const write = (files) => {
  for (const file of files) {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), `${file}\n`.repeat(9));
  }
  git('add', '-A');
};
const commit = () => git('commit', '-q', '--allow-empty', '-m', 'a commit');
git('init', '-q', '-b', 'main');
mkdirSync(join(repo, 'scripts'));
cpSync('scripts/plan-suites.mjs', join(repo, 'scripts/plan-suites.mjs'));
write(['scripts/restore.sh']);
commit();
const cut = git('rev-parse', 'HEAD');
write(['deploy/helm/on-main.yaml']);
commit();

/** Runs the plan for a pull request that makes `change`. `pushed` is the head GitHub names. */
function plan(change, { pushed } = {}) {
  git('checkout', '-q', '-B', 'pr', cut);
  change();
  commit();
  const HEAD = pushed ?? git('rev-parse', 'HEAD');
  git('checkout', '-q', '--detach', 'main');
  git('merge', '-q', '--no-ff', '-m', 'merge', 'pr');
  const result = runStep(gate, 'Choose the suites', { env: { HEAD }, cwd: repo });
  return {
    ...result,
    chosen: Object.keys(result.outputs).filter((suite) => result.outputs[suite] === 'true'),
  };
}

test('the plan takes what the pull request changes, and not what main changed since', () => {
  assert.deepEqual(plan(() => write(['apps/web/app/page.tsx'])).chosen, ['smoke']);
  const docs = plan(() => write(['docs/deploy.md']));
  assert.deepEqual([docs.status, docs.chosen], [0, []]);
  assert.equal(docs.outputs.smoke, 'false');
});

test('a change that main has too still counts, because main can take it back', () => {
  const both = 'deploy/helm/on-main.yaml';
  assert.deepEqual(plan(() => write([both, 'docs/deploy.md'])).chosen, ['smoke', 'helm']);
});

test('any file name counts', () => {
  assert.deepEqual(plan(() => write(['apps/web/public/a "b"\né.png'])).chosen, ['smoke']);
});

test('a file that moved away counts too', () => {
  const moved = () => {
    mkdirSync(join(repo, 'docs'), { recursive: true });
    git('mv', 'scripts/restore.sh', 'docs/old.sh');
  };
  assert.deepEqual(plan(moved).chosen, ['upgrade', 'backup']);
});

test('no plan without a change, and none for the merge commit of an older push', () => {
  const page = () => write(['apps/web/app/page.tsx']);
  for (const result of [plan(() => {}), plan(page, { pushed: head })]) {
    assert.notEqual(result.status, 0);
    assert.deepEqual(result.outputs, {});
  }
});

/** What the last job writes. `results` differ from: smoke was needed and passed, nothing else was. */
function report(results = {}, { plan: planned = 'success', outputs = {} } = {}) {
  const wanted = { ...Object.fromEntries(suites.map((suite) => [suite, 'false'])), smoke: 'true' };
  const needs = {
    plan: { result: planned, outputs: { ...wanted, ...outputs } },
    ...Object.fromEntries(suites.map((suite) => [suite, { result: 'skipped', outputs: {} }])),
    smoke: { result: 'success', outputs: {} },
  };
  for (const [suite, result] of Object.entries(results)) {
    needs[suite] = { result, outputs: {} };
  }
  const { status, calls } = runStep(gate, 'Write the merge-gate status', {
    env: { HEAD: head, NEEDS: JSON.stringify(needs, null, 2) },
  });
  const [[state, description], ...others] = statusesOf(calls);
  assert.deepEqual(others, []);
  assert.equal(status === 0, state === 'success');
  return [state, description];
}
const PASSED = ['success', 'Every slow suite this pull request needs has passed'];

test('green when the suites the plan chose have passed', () => {
  assert.deepEqual(report(), PASSED);
  // Only docs.
  assert.deepEqual(report({ smoke: 'skipped' }, { outputs: { smoke: 'false' } }), PASSED);
});

test('red when a suite failed, ran out of time or was cancelled', () => {
  assert.deepEqual(report({ smoke: 'failure', helm: 'cancelled' }), [
    'failure',
    'Not passed: smoke, helm',
  ]);
});

test('red when a suite was skipped although the plan chose it, or did not mention it', () => {
  assert.deepEqual(report({ smoke: 'skipped' }), ['failure', 'Not passed: smoke']);
  assert.deepEqual(report({}, { outputs: { backup: undefined } }), [
    'failure',
    'Not passed: backup',
  ]);
});

test('red when there is no plan, whatever the suites say', () => {
  for (const planned of ['failure', 'cancelled']) {
    assert.deepEqual(report({}, { plan: planned }), ['failure', 'Not passed: plan']);
  }
});

test('the names of every suite fit into the status', () => {
  const [state] = report(Object.fromEntries(suites.map((suite) => [suite, 'failure'])));
  assert.equal(state, 'failure');
});

test('the report also runs after a failure or a cancel, but not when the gate did not start', () => {
  const runs = (result) => evaluate(conditionOf(jobs.report), { needs: { plan: { result } } });
  assert.match(conditionOf(jobs.report), /^always\(\) && /);
  assert.deepEqual(['success', 'failure', 'cancelled', 'skipped'].map(runs), [
    true,
    true,
    true,
    false,
  ]);
});
