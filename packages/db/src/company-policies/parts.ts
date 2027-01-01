import { isSamePolicy } from '@open-lms/contracts';
import { type CompanyPolicyPart } from '../audit-company-policies.js';
import { type NewCompanyPolicy, type PolicyContent } from './types.js';

/** The columns that hold these words. The ones that do not are emptied. */
export const columnsOf = (content: PolicyContent) => ({
  body: content.kind === 'text' ? content.text : null,
  url: content.kind === 'link' ? content.url : null,
  doc: content.kind === 'page' ? content.doc : null,
});

/** What a save changes of a policy. */
export function partsChanged(
  before: Pick<NewCompanyPolicy, 'title' | 'content' | 'mustAccept'>,
  given: NewCompanyPolicy,
): CompanyPolicyPart[] {
  return [
    ...(before.title === given.title ? [] : (['title'] as const)),
    ...(isSamePolicy(before.content, given.content) ? [] : (['content'] as const)),
    ...(before.mustAccept === given.mustAccept ? [] : (['mustAccept'] as const)),
  ];
}
