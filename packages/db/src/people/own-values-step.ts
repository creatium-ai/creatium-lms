import { type PersonChange } from '../audit-people.js';
import { type OwnValueGiven } from '../own-fields/value.js';
import { writeOwnValues } from '../own-fields/values-write.js';
import { type AccountScene, type Step } from './change.js';

interface Given {
  ownFields?: readonly OwnValueGiven[];
  was?: { ownFields?: readonly OwnValueGiven[] };
}

/**
 * An edit of a person together with what they have in the company's own fields: one save, and one
 * record of it. A value that is refused undoes the edit too, as it is thrown.
 */
export const withOwnValues =
  (edit: Step<AccountScene>, { ownFields = [], was }: Given): Step<AccountScene> =>
  async (scene, target) => {
    const edited = await edit(scene, target);
    if (typeof edited === 'string' || ownFields.length === 0) {
      return edited;
    }
    const { id: userId, organisationId } = target.row;
    const of = { organisationId, userId };
    const written = await writeOwnValues(scene.tx, of, ownFields, was?.ownFields);
    if (written.length === 0) {
      return edited;
    }
    const { changed = [] } = (edited?.details ?? {}) as Partial<PersonChange>;
    return {
      action: 'person.updated',
      targetId: userId,
      details: { changed: [...changed, 'ownFields'], ownFields: written },
    };
  };
