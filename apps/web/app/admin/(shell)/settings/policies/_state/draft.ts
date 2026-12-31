import {
  CompanyPolicyContent,
  COMPANY_POLICY_LIMITS,
  NewCompanyPolicyBody,
  type CompanyPolicy,
} from '@open-lms/contracts';
import { WRONG } from '../_copy';

/** A policy as it stands in the form. Both the text and the link are kept while one is chosen. */
export interface PolicyDraft {
  title: string;
  kind: 'text' | 'link';
  text: string;
  url: string;
  mustAccept: boolean;
}

export type DraftErrors = Partial<Record<'title' | 'text' | 'url', string>>;

const EMPTY: PolicyDraft = { title: '', kind: 'text', text: '', url: '', mustAccept: true };

export function draftOf(policy: CompanyPolicy | null): PolicyDraft {
  if (policy === null) {
    return EMPTY;
  }
  const { title, content, mustAccept } = policy;
  return { ...EMPTY, title, mustAccept, ...content };
}

const contentOf = ({ kind, text, url }: PolicyDraft) =>
  kind === 'text' ? { kind, text } : { kind, url: url.trim() };

function contentError({ kind, text }: PolicyDraft): DraftErrors {
  if (kind === 'link') {
    return { url: WRONG.link };
  }
  return { text: text.trim().length > COMPANY_POLICY_LIMITS.text ? WRONG.tooLong : WRONG.text };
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
    title.data !== policy.title || JSON.stringify(content.data) !== JSON.stringify(policy.content)
  );
}
