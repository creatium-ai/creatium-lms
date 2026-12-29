// What the tests of the GitHub workflows share: reading the files, and running a step's Bash with a
// `gh` that answers from a list and never reaches GitHub.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

const DIR = '.github/workflows';
const FAKE_GH = `
gh() {
  jq -cn '$ARGS.positional' --args -- "$@" >> "$FAKE_CALLS"
  local endpoint='' filter='' write=no answer
  while (( $# )); do
    case "$1" in
      repos/*) endpoint=$1 ;;
      --jq) filter=$2; shift ;;
      -f|-X) write=yes; shift ;;
    esac
    shift
  done
  answer=$(jq -c --arg endpoint "$endpoint" '.[$endpoint]' <<<"$FAKE_ANSWERS")
  if [[ $answer == null && $write == no ]]; then answer='"HTTP 404"'; fi
  if [[ $answer == '"HTTP '* ]]; then echo "gh: refused (\${answer//\\"/})" >&2; return 1; fi
  if [[ -n $filter ]]; then jq -r "$filter" <<<"$answer"; fi
}
`;

export const workflowNames = () => readdirSync(DIR).map((file) => file.replace('.yml', ''));
/** Its text, with `\n` line ends also in a checkout on Windows. */
export const readWorkflow = (name) =>
  readFileSync(join(DIR, `${name}.yml`), 'utf8').replaceAll('\r\n', '\n');
export const titleOf = (workflow) => workflow.match(/^name: (.*)$/m)[1];

/** The text of each job, by its name. */
export function jobsOf(workflow) {
  const text = workflow.split(/^jobs:\n/m)[1];
  const parts = text.split(/^ {2}([\w-]+):\n/m).slice(1);
  return Object.fromEntries(
    parts.flatMap((part, i) => (i % 2 === 0 ? [[part, parts[i + 1]]] : [])),
  );
}

/** The `permissions` of a workflow (no indent) or of a job (four spaces). */
export function permissionsOf(text, indent = '') {
  const block = text.match(
    new RegExp(`^${indent}permissions:\\n((?:${indent}  [a-z-]+: \\w+\\n)+)`, 'm'),
  );
  return block ? block[1].trim().split(/\n\s*/) : [];
}

/** The slow suites a workflow runs: job, the workflow it calls and what that is allowed. */
export const callsOf = (workflow) =>
  Object.entries(jobsOf(workflow)).flatMap(([job, text]) => {
    const file = text.match(/^ {4}uses: \.\/\.github\/workflows\/([\w-]+)\.yml$/m)?.[1];
    return file ? [{ job, file, permissions: permissionsOf(text, '    ') }] : [];
  });

/** The `if` of a job. */
export const conditionOf = (job) => job.match(/^ {4}if: (?:>-\n)?((?:.*\n)(?: {6}.*\n)*)/m)[1];

/** What GitHub makes of an expression, for the few functions and operators these files use. */
export function evaluate(expression, context) {
  const at = (from, path) => path.split('.').reduce((value, key) => value?.[key], from);
  const get = (path) => {
    const [found, field] = path.split('.*.');
    const value = at(context, found);
    return field ? (value ?? []).map((item) => at(item, field)) : value;
  };
  const script = expression
    .replace(/^\s*\$\{\{|\}\}\s*$/g, '')
    .replace(/\b(?:github|needs|inputs)(?:\.[\w*-]+)+/g, (path) => `get('${path}')`);
  return new Function('get', 'contains', 'fromJSON', 'always', `return (${script});`)(
    get,
    (list, item) => list.includes(item),
    JSON.parse,
    () => true,
  );
}

/**
 * Runs the Bash of a named step. `answers` holds what `gh api` prints for an endpoint. An endpoint
 * without an answer is a 404 when read and works when written to. An answer such as `HTTP 403` fails.
 */
export function runStep(workflow, step, { env = {}, answers = {}, cwd } = {}) {
  const script = workflow
    .split(`- name: ${step}\n`)[1]
    .match(/^ {8}run: \|\n((?: {10}.*\n|\n)+)/m)[1]
    .replace(/^ {10}/gm, '');
  const dir = mkdtempSync(join(tmpdir(), 'lms-workflow-'));
  try {
    const [calls, output] = [join(dir, 'calls'), join(dir, 'output')];
    writeFileSync(calls, '');
    writeFileSync(output, '');
    // The shell GitHub uses for a step that names none.
    const { status, stdout, stderr } = spawnSync('bash', ['-e', '-c', FAKE_GH + script], {
      cwd,
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        GITHUB_REPOSITORY: 'example/lms',
        GITHUB_SERVER_URL: 'https://github.com',
        GITHUB_RUN_ID: '42',
        GITHUB_OUTPUT: output,
        RUNNER_TEMP: dir,
        FAKE_CALLS: calls,
        FAKE_ANSWERS: JSON.stringify(answers),
        ...env,
      },
    });
    return {
      status,
      text: stdout + stderr,
      calls: readFileSync(calls, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line)),
      outputs: Object.fromEntries(
        [...readFileSync(output, 'utf8').matchAll(/^(.*?)=(.*)$/gm)].map(([, k, v]) => [k, v]),
      ),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
