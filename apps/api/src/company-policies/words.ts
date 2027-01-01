import { type PageDoc, type PolicyWords } from '@open-lms/contracts';
import { type PolicyContent } from '@open-lms/db';

const wordsOf = (content: PolicyContent): PolicyWords =>
  content.kind === 'page' ? { kind: 'page', doc: content.doc as PageDoc } : content;

/** A policy as the database keeps it. The shape of the response reads its page before it is sent. */
export const withWords = <P extends { content: PolicyContent }>(policy: P) => ({
  ...policy,
  content: wordsOf(policy.content),
});
