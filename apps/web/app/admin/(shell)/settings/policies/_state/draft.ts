import {
  CompanyPolicyContent,
  isSamePolicy,
  MAX_POLICY_TEXT,
  NewCompanyPolicyBody,
  pageOfText,
  policyWords,
  type CompanyPolicy,
  type PageDoc,
} from '@open-lms/contracts';
import { WRONG } from '../_copy';

/** A policy as it stands in the form. Both the text and the link are kept while one is chosen. */
export interface PolicyDraft {
  title: string;
  kind: 'page' | 'link';
  doc: PageDoc;
  url: string;
  mustAccept: boolean;
}

export type DraftErrors = Partial<Record<'title' | 'text' | 'url', string>>;

const NO_WORDS: PageDoc = { type: 'doc', content: [] };
const EMPTY: PolicyDraft = {
  title: '',
  kind: 'page',
  doc: NO_WORDS,
  url: '',
  mustAccept: true,
};

export function draftOf(policy: CompanyPolicy | null): PolicyDraft {
  if (policy === null) {
    return EMPTY;
  }
  const { title, content, mustAccept } = policy;
  // Plain text from before opens as the page it looks like.
  const words =
    content.kind === 'text' ? { kind: 'page' as const, doc: pageOfText(content.text) } : content;
  return { ...EMPTY, title, mustAccept, ...words };
}

const contentOf = ({ kind, doc, url }: PolicyDraft) =>
  kind === 'page' ? { kind, doc } : { kind, url: url.trim() };

function contentError({ kind, doc }: PolicyDraft): DraftErrors {
  if (kind === 'link') {
    return { url: WRONG.link };
  }
  const words = policyWords(doc);
  if (words.trim() === '') {
    return { text: WRONG.text };
  }
  return { text: words.length > MAX_POLICY_TEXT ? WRONG.tooLong : WRONG.parts };
}

/** What is wrong before anything is sent. */
export function errorsOf(draft: PolicyDraft): DraftErrors {
  const isTitled = NewCompanyPolicyBody.shape.title.safeParse(draft.title).success;
  const isWritten = CompanyPolicyContent.safeParse(contentOf(draft)).success;
  return {
    ...(isTitled ? {} : { title: WRONG.title }),
    ...(isWritten ? {} : contentError(draft)),
  };
}

export const givenOf = (draft: PolicyDraft) => ({
  title: draft.title,
  content: contentOf(draft),
  mustAccept: draft.mustAccept,
});

/** Whether a save of this published policy gives people other words to read. */
export function hasNewWords(policy: CompanyPolicy, draft: PolicyDraft): boolean {
  const title = NewCompanyPolicyBody.shape.title.safeParse(draft.title);
  const content = CompanyPolicyContent.safeParse(contentOf(draft));
  return (
    title.data !== policy.title || !content.success || !isSamePolicy(content.data, policy.content)
  );
}
