// Root files every package reads, which turbo --affected maps only to the root package.
// turbo.json and packages/config/** are absent: --affected already widens those itself.
const SHARED_ROOT_FILES = [
  /^package\.json$/,
  /^pnpm-lock\.yaml$/,
  /^pnpm-workspace\.yaml$/,
  /^tsconfig[^/]*\.json$/,
  /^eslint\.config\.mjs$/,
  /^\.nvmrc$/,
  /^\.github\/workflows\/ci\.yml$/,
  // The rules below: a mistake in them would otherwise skip the checks that show it.
  /^scripts\/(ci-)?turbo-scope\.mjs$/,
];

// What the browser smoke tests load. turbo adds these two when a package they depend on changes.
const SMOKE_PACKAGES = ['@open-lms/web', '@open-lms/e2e'];
// Outside the packages, what they do not read. A path missing here only means that they run.
const UNREAD_BY_SMOKE = [
  /^docs\//,
  // e2e/helpers/keycloak-page.ts reads the sign-in theme.
  /^deploy\/(?!keycloak\/themes\/)/,
  /^scripts\//,
  /^\.github\/workflows\//,
  /^[^/]+\.md$/,
  /^\.env\.example$/,
  /^render\.yaml$/,
];

const EVERYTHING = '';
const AFFECTED = '--affected';

const isSharedRootFile = (file) => SHARED_ROOT_FILES.some((pattern) => pattern.test(file));

/**
 * Extra turbo arguments for CI: `--affected` on a PR, nothing (every package) on main
 * or when the PR touches a shared root file. `changedFiles` is null without a PR base.
 */
export function turboScope(changedFiles) {
  if (changedFiles === null) {
    return { args: EVERYTHING, reason: 'no PR base: running every package' };
  }
  const shared = changedFiles.find(isSharedRootFile);
  if (shared) {
    return {
      args: EVERYTHING,
      reason: `${shared} is shared by every package: running every package`,
    };
  }
  return { args: AFFECTED, reason: 'running only affected packages and their dependents' };
}

const runSmoke = (reason) => ({ run: true, reason: `browser smoke tests run: ${reason}` });

/**
 * Whether CI runs the browser smoke tests. `changedFiles` is null without a PR base. `packages`
 * and `affected` are turbo's lists of `{ name, path }`: every package, and those the PR can
 * change. Null when turbo could not say. Anything unknown means run.
 */
export function browserSmoke({ changedFiles, packages, affected }) {
  if (changedFiles === null) {
    return runSmoke('no PR base');
  }
  if (changedFiles.length === 0 || !packages || !affected) {
    return runSmoke('the changes are not known');
  }
  const missing = SMOKE_PACKAGES.find((name) => !packages.some((one) => one.name === name));
  if (missing) {
    return runSmoke(`${missing} is not in the workspace`);
  }
  const changed = affected.find(({ name }) => SMOKE_PACKAGES.includes(name));
  if (changed) {
    return runSmoke(`${changed.name} is affected`);
  }
  const packageOf = (file) => packages.find(({ path }) => file.startsWith(`${path}/`));
  const unlisted = changedFiles.find((file) => {
    const changedPackage = packageOf(file);
    return changedPackage && !affected.some(({ name }) => name === changedPackage.name);
  });
  if (unlisted) {
    return runSmoke(`turbo did not list the package of ${unlisted}`);
  }
  const unread = (file) => UNREAD_BY_SMOKE.some((pattern) => pattern.test(file));
  const other = changedFiles.find(
    (file) => isSharedRootFile(file) || !(packageOf(file) || unread(file)),
  );
  if (other) {
    return runSmoke(`they may read ${other}`);
  }
  return { run: false, reason: 'browser smoke tests skipped: nothing they load changed' };
}
