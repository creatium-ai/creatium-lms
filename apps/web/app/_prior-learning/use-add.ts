import { NewPriorLearning } from '@open-lms/contracts';
import { useState, type FormEvent } from 'react';
import { unlessOld } from '../_update/old-page';
import { addPriorLearningAction } from './actions';
import { FORM, SENT } from './copy';
import { sendFile } from './file';

export type Field = 'title' | 'issuer' | 'issuedOn' | 'expiresOn' | 'link';
export type Draft = Record<Field, string>;
const EMPTY: Draft = { title: '', issuer: '', issuedOn: '', expiresOn: '', link: '' };

const WRONG: Record<Field, string> = {
  title: FORM.titleWrong,
  issuer: FORM.issuerWrong,
  issuedOn: FORM.issuedOnWrong,
  expiresOn: FORM.expiresOnWrong,
  link: FORM.linkWrong,
};

const read = ({ expiresOn, link, ...draft }: Draft) =>
  NewPriorLearning.safeParse({
    ...draft,
    expiresOn: expiresOn || null,
    link: link.trim() || null,
  });

/** What each field has to hear. */
function wrongIn(draft: Draft): Partial<Draft> {
  const { error } = read(draft);
  const fields = new Set(error?.issues.map(({ path }) => path[0]));
  return Object.fromEntries(Object.entries(WRONG).filter(([field]) => fields.has(field)));
}

/** Kept, with what went wrong with its file. */
export type Added = (id: string, problem: string | null) => void;

/** The certificate first, then its file. One whose file does not arrive is there without it. */
export function useAdd(onAdded: Added) {
  const [draft, setDraft] = useState(EMPTY);
  const [file, setFile] = useState<File | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const hasProof = file !== null || draft.link.trim() !== '';
  const send = async (body: NewPriorLearning): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const answer = await unlessOld(addPriorLearningAction(body), { kind: 'lost' as const });
    if (answer?.kind === 'saved') {
      onAdded(answer.id, file === null ? null : await sendFile(answer.id, file));
      return;
    }
    setProblem(answer === null ? null : SENT[answer.kind]);
    setBusy(false);
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setTried(true);
    const body = read(draft);
    if (body.success && hasProof && !busy) {
      void send(body.data);
    }
  };
  return {
    draft,
    change: (field: Field, value: string) => setDraft((now) => ({ ...now, [field]: value })),
    file,
    setFile,
    wrong: tried ? wrongIn(draft) : {},
    lacksProof: tried && !hasProof,
    busy,
    problem,
    submit,
  };
}
