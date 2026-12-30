import 'server-only';
import { PersonParams, type OwnField } from '@open-lms/contracts';
import { fetchOwnFields } from '../../../../_api/own-fields';
import { loadPerson } from '../../../../_api/people';

export type OwnFieldsView =
  | { kind: 'fields'; fields: OwnField[] }
  /** They could not be read just now. The rest of the person's page is still shown. */
  | { kind: 'problem' };

/**
 * The company's own fields for one person's page. Null when there is none the viewer may see: the
 * person's own answer says so, and nothing more is asked.
 */
export async function loadOwnFields(rawId: unknown): Promise<OwnFieldsView | null> {
  const params = PersonParams.safeParse({ id: rawId });
  const person = params.success ? await loadPerson(params.data.id) : null;
  if (!person?.ok || person.data.ownFields === undefined) {
    return null;
  }
  const answer = await fetchOwnFields();
  return answer.ok ? { kind: 'fields', fields: answer.data.items } : { kind: 'problem' };
}
