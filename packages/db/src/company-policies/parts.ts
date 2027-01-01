import { type CompanyPolicyPart } from '../audit-company-policies.js';
import { type NewCompanyPolicy, type PolicyContent } from './types.js';

/** The columns that hold these words. */
export const columnsOf = (content: PolicyContent) =>
  content.kind === 'text' ? { body: content.text, url: null } : { body: null, url: content.url };

const isSameContent = (one: PolicyContent, other: PolicyContent): boolean => {
  const [a, b] = [columnsOf(one), columnsOf(other)];
  return a.body === b.body && a.url === b.url;
};

/** What a save changes of a policy. */
export function partsChanged(
  before: Pick<NewCompanyPolicy, 'title' | 'content' | 'mustAccept'>,
  given: NewCompanyPolicy,
): CompanyPolicyPart[] {
  return [
    ...(before.title === given.title ? [] : (['title'] as const)),
    ...(isSameContent(before.content, given.content) ? [] : (['content'] as const)),
    ...(before.mustAccept === given.mustAccept ? [] : (['mustAccept'] as const)),
  ];
}
