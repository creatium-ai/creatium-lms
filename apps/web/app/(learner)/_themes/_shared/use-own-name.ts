import { MyNameBody } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { refreshAfterChange } from '../../../_update/old-page';
import { saveMyName } from '../../_client/learner-api';
import { mayBeSaved } from '../../_client/may-be-saved';
import { NAME_COPY, whyInvalid, whyNotSaved } from './own-name-copy';
import { useNameDoubt, whetherSaved, type Doubt } from './use-name-doubt';

export interface OwnName {
  /** The name to show: the one just saved, until the server's own copy arrives. */
  name: string;
  /** What a screen reader hears after a save. */
  said: string;
  editing: boolean;
  saving: boolean;
  text: string;
  problem: string | null;
  /** Counts the refusals of one text: the same words again are a new problem to tell. */
  refusals: number;
  /** True while the field says that nobody knows whether its name was saved. */
  isUnsure: boolean;
  /** That name, once the field is left: the one shown may be old. */
  maybe: string | null;
  /** True while it is asked again beside the name, not in the field. */
  looking: boolean;
  /** Asks again whether it was. False while nobody knows. */
  lookAgain: () => Promise<boolean>;
  edit: () => void;
  type: (text: string) => void;
  /** Does nothing during a save: its answer still has to reach the person. */
  cancel: () => void;
  save: () => Promise<void>;
}

type Draft = Pick<OwnName, 'text' | 'problem' | 'refusals' | 'saving' | 'isUnsure'>;
const NO_DRAFT: Draft = {
  text: '',
  problem: null,
  refusals: 0,
  saving: false,
  isUnsure: false,
};

type Took = (name: string) => void;

/** The name to show, and what to do with one the API has just taken. */
function useShownName(given: string): { name: string; said: string; took: Took } {
  const router = useRouter();
  const [saved, setSaved] = useState<{ over: string; name: string } | null>(null);
  const took = (name: string): void => {
    setSaved({ over: given, name });
    // The name is on other pages too, and the browser keeps pages it has shown.
    refreshAfterChange(router);
  };
  return {
    name: saved?.over === given ? saved.name : given,
    said: saved === null ? '' : NAME_COPY.saved(saved.name),
    took,
  };
}

/** The name being typed, if any, and what is wrong with it. */
function useDraft() {
  const [draft, setDraft] = useState<Draft | null>(null);
  const now = draft ?? NO_DRAFT;
  const start = (text: string): void => setDraft({ ...NO_DRAFT, text });
  const wait = (): void => setDraft({ ...now, problem: null, saving: true });
  const refuse = (problem: string, isUnsure = false): void =>
    setDraft({ ...now, problem, refusals: now.refusals + 1, saving: false, isUnsure });
  const end = (): void => setDraft(null);
  /** Closes the field only while it still holds this name: nothing typed since is taken away. */
  const endOf = (name: string): void =>
    setDraft((held) => (held?.text === name && !held.saving ? null : held));
  return { ...now, editing: draft !== null, start, wait, refuse, end, endOf };
}

type Beside = ReturnType<typeof useNameDoubt>;

/** What came of a name that was sent: shown when it is stored, else said in the field. */
function settlingOf(draft: ReturnType<typeof useDraft>, beside: Beside, took: Took) {
  const saved = (name: string): void => {
    beside.setDoubt(null);
    took(name);
    draft.end();
  };
  const savedAfterAll = (name: string): void => {
    took(name);
    draft.endOf(name);
  };
  const settle = async (open: Doubt): Promise<boolean> => {
    const end = await whetherSaved(open);
    if (end.isMade) {
      saved(open.sent);
      return true;
    }
    beside.setDoubt(end.isUnsure ? open : null);
    draft.refuse(whyNotSaved(end.failure), end.isUnsure);
    if (!end.isUnsure && mayBeSaved(open.failure)) {
      beside.lookLater(open, savedAfterAll);
    }
    return !end.isUnsure;
  };
  return { saved, settle };
}

/** Sends the name. One whose answer is lost may be stored, so then what is stored says it. */
function useSaving(draft: ReturnType<typeof useDraft>, took: Took) {
  const beside = useNameDoubt(took);
  const { doubt } = beside;
  const { saved, settle } = settlingOf(draft, beside, took);
  const send = async (sent: string): Promise<void> => {
    beside.dropAnswers();
    draft.wait();
    const result = await saveMyName(sent);
    if (result.ok) {
      saved(result.data.displayName ?? sent);
    } else {
      await settle({ sent, failure: result.failure });
    }
  };
  const look = async (): Promise<boolean> => {
    if (doubt === null || !draft.isUnsure) {
      return beside.look();
    }
    draft.wait();
    return settle(doubt);
  };
  const leave = (): void => {
    draft.end();
    void beside.look();
  };
  return { maybe: doubt?.sent ?? null, looking: beside.looking, send, look, leave };
}

/** The person's name and the change they are making to it. `email` is no name to start from. */
export function useOwnName(given: string, email: string | undefined): OwnName {
  const { name, said, took } = useShownName(given);
  const draft = useDraft();
  const { maybe, looking, send, look, leave } = useSaving(draft, took);
  const start = name === email ? '' : name;
  const { text, problem, refusals, saving, editing } = draft;
  const cancel = (): void => (saving ? undefined : leave());

  async function save(): Promise<void> {
    const body = MyNameBody.safeParse({ displayName: text });
    if (!body.success) {
      draft.refuse(whyInvalid(text));
    } else if (body.data.displayName === start && maybe === null) {
      draft.end();
    } else if (!saving) {
      await send(body.data.displayName);
    }
  }

  return {
    ...{ name, editing, saving, looking, text, problem, refusals, cancel, save },
    isUnsure: draft.isUnsure,
    maybe: editing ? null : maybe,
    // An old success is not said again once something went wrong after it.
    said: problem === null && maybe === null ? said : '',
    lookAgain: look,
    edit: () => draft.start(start),
    type: draft.start,
  };
}
