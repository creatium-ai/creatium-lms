import { type NewOwnField, type OwnFieldRow } from './types.js';

/**
 * Whether a field already made can be what is asked for again. Its kind never changes. The rest is
 * only known until its first change: after that, somebody may have named it otherwise.
 */
export const isAsAsked = (made: OwnFieldRow, { options = [], ...given }: NewOwnField): boolean =>
  made.kind === given.kind &&
  (made.revision > 0 ||
    (made.name === given.name &&
      made.isUnique === given.isUnique &&
      made.managersSee === given.managersSee &&
      made.options.map(({ name }) => name).join('\n') === options.join('\n')));
