// Changes that Vitest cannot reliably connect through static imports.
const shared = [
  /^(\.github\/|scripts\/ci-|packages\/(contracts|config)\/|packages\/db\/(migrations|src\/schema))/,
  /(^|\/)(package\.json|pnpm-.*\.yaml|turbo\.json|tsconfig.*\.json|vitest\..*)$/,
  /(^|\/)(__tests__|test|tests|fixtures|helpers|test-utils)\/(?!.*\.(test|spec)\.)/,
  /(^|\/)[^/]*(fixture|test-helper|test-db|test-setup|global-setup|seed)[^/]*$/,
];

export function fullSuite(files) {
  return !files || files.some((file) => shared.some((pattern) => pattern.test(file)));
}

// Always include boundary tests, even on documentation-only changes. Check both file
// names and contents because many route tests include their denial cases inline.
const boundary =
  /permission|sign[-_ ]?in|login|auth|session|access|cross[-_ ]?(org|company|tenant)|another (org|company|tenant)|other (org|company|tenant)|wrong (org|company|tenant)|isolation|tenant|forbidden|unauthori[sz]ed|not allowed|denied|role|(?:401|403)\b/i;

// These tests inspect files outside the import graph, including newly added routes.
const readsSource = /\b(?:readFile|readdir|glob)(?:Sync)?\b|import\.meta\.glob/;

export function requiredTest(file, text) {
  return boundary.test(file) || boundary.test(text) || readsSource.test(text);
}

export function modeFor(dir, files, affected) {
  if (fullSuite(files)) return 'all';
  if (!affected) return 'required';
  // A dependent may consume generated JS instead of importing the changed source.
  if (files.some((file) => !file.startsWith(dir + '/'))) return 'all';
  return 'changed';
}
