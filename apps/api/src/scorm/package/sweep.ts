import {
  CompanyClosedError,
  forgetPackageLeftovers,
  packageLeftoversOf,
  postponePackageLeftover,
  requireOpenCompany,
  type Database,
  type PackageLeftover,
} from '@open-lms/db';
import { reasonOf } from '../../errors.js';
import { type Log } from '../../http/request-context.js';
import { jobSchedule } from '../../jobs/track.js';
import { type ObjectStore } from '../../storage/object-store.js';

const EVERY_MS = 15 * 60 * 1000;
const ID = '[0-9a-f-]{36}';

// What is deleted is everything below the prefix, so it has to be one package of that company. Or
// one video or lesson file: a course that comes from a file notes those here too, until it has them.
const isOnePackage = ({ storagePrefix, organisationId }: PackageLeftover): boolean =>
  new RegExp(`^(scorm|cmi5)/${organisationId}/${ID}/${ID}/$`).test(storagePrefix) ||
  new RegExp(`^(videos|lesson-files)/${organisationId}/${ID}$`).test(storagePrefix);

async function removeOne(db: Database, store: ObjectStore, left: PackageLeftover): Promise<void> {
  if (!isOnePackage(left)) {
    throw new Error('not the place of one package');
  }
  // It can close while storage is working on an earlier one.
  await requireOpenCompany(db, left.organisationId);
  await store.deletePrefix(left.storagePrefix);
}

/** Removes the files of deleted packages from storage first, and then our record of them. */
export async function sweepPackages(db: Database, store: ObjectStore, log: Log) {
  let failed = 0;
  let removed = 0;
  for (const left of await packageLeftoversOf(db)) {
    const { storagePrefix } = left;
    try {
      await removeOne(db, store, left);
      await forgetPackageLeftovers(db, [storagePrefix]);
      removed += 1;
    } catch (err) {
      if (err instanceof CompanyClosedError) {
        continue;
      }
      failed += 1;
      log({
        level: 'error',
        msg: 'package files not removed',
        storagePrefix,
        error: reasonOf(err),
      });
      // Postponing only changes the queue order. The row is still there for another round.
      await postponePackageLeftover(db, storagePrefix).catch(() => {
        log({ level: 'error', msg: 'package cleanup not postponed' });
      });
    }
  }
  if (removed > 0) {
    log({ level: 'info', msg: 'files of deleted packages removed', packages: removed });
  }
  return { succeeded: removed, failed };
}

/** Sweeps now and then every quarter of an hour. Safe on several API servers at once. */
export function startPackageSweep(db: Database, store: ObjectStore, log: Log): () => void {
  const work = async () => {
    try {
      return await sweepPackages(db, store, log);
    } catch (err) {
      log({ level: 'error', msg: 'package sweep failed', error: reasonOf(err) });
      return { succeeded: 0, failed: 1 };
    }
  };
  return jobSchedule({ db, name: 'package-files', log, everyMs: EVERY_MS, work });
}
