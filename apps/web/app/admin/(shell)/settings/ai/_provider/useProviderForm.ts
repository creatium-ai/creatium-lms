'use client';

import type { AiProviderId, AiProviderSettings, AiProviderState } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../../../../_ui/useFreshAfterLeaving';
import { useLostSaves } from '../../../../_form/useLostSaves';
import { aiProviderAction } from './actions';
import type { AiField, AiProviderAction, AiProviderAnswer } from './change';
import { lost } from './lost';

type Values = Record<AiField, string>;
export type Doing = AiProviderAction['do'];

const valuesOf = ({ model, endpoint }: AiProviderState): Values => ({
  model,
  endpoint: endpoint ?? '',
  key: '',
});

const stateIn = ({ providers }: AiProviderSettings, id: AiProviderId): AiProviderState =>
  providers.find(({ provider }) => provider === id) ?? {
    provider: id,
    model: '',
    endpoint: null,
    key: null,
  };

/** Sends one action at a time and keeps how it ended. */
function useSend() {
  const leaveStale = useFreshAfterLeaving();
  const busy = useRef(false);
  const [doing, setDoing] = useState<Doing | null>(null);
  const [answer, setAnswer] = useState<AiProviderAnswer | null>(null);
  const send = async (action: AiProviderAction): Promise<AiProviderAnswer | null> => {
    if (busy.current) {
      return null;
    }
    busy.current = true;
    setDoing(action.do);
    setAnswer(null);
    const said = await aiProviderAction(action).catch(() => lost(action.do));
    busy.current = false;
    setDoing(null);
    setAnswer(said);
    if (said.kind === 'unreachable') {
      leaveStale();
    }
    return said;
  };
  return { doing, answer, clear: () => setAnswer(null), send };
}

/** What an action sends. A key goes only when one was typed; an address only for Azure. */
function actionOf(what: Doing, { provider, key: saved }: AiProviderState, values: Values) {
  const seenChangedAt = saved?.changedAt ?? 'none';
  if (what === 'use') {
    return { do: what, provider };
  }
  if (what === 'remove') {
    return { do: what, provider, seenChangedAt };
  }
  const { key, model, endpoint } = values;
  const address = provider === 'azure_openai' ? { endpoint } : {};
  return { do: what, provider, body: { model, ...(key && { key }), ...address, seenChangedAt } };
}

/**
 * What was typed, over what is saved now. A field nobody touched goes along with what is saved.
 * `before` is what the form opened with, and each save of it that got no answer.
 */
function mergedOver(now: AiProviderState, before: readonly Values[], typed: Values): Values {
  const next = valuesOf(now);
  const mine = (field: AiField) =>
    before.some((one) => one[field] !== typed[field]) ? typed[field] : next[field];
  return { model: mine('model'), endpoint: mine('endpoint'), key: typed.key };
}

const isLostSave = (answer: AiProviderAnswer | null, what: Doing): boolean =>
  answer?.kind === 'unreachable' && what === 'save';

/** The providers as stored, the one shown, and what is typed for it. */
function useShown(initial: AiProviderSettings) {
  const [settings, setSettings] = useState(initial);
  const [id, setId] = useState<AiProviderId>(initial.inUse ?? 'openai');
  const shown = stateIn(settings, id);
  const [values, setValues] = useState(() => valuesOf(shown));
  const [replacing, setReplacing] = useState(false);
  const show = (from: AiProviderSettings, provider: AiProviderId, typed?: Values): void => {
    setSettings(from);
    setId(provider);
    setValues(typed ?? valuesOf(stateIn(from, provider)));
    // A first key that was typed here still needs its field when there is one by now.
    setReplacing(typed !== undefined && typed.key !== '');
  };
  return { settings, id, shown, values, setValues, replacing, setReplacing, show };
}

/** The section's state, and what its controls do. */
export function useProviderForm(initial: AiProviderSettings) {
  const { id, show, setValues, replacing, setReplacing, ...state } = useShown(initial);
  const { settings, shown, values } = state;
  const { send, clear, ...sending } = useSend();
  const { lost: tried, lose, forget } = useLostSaves<Values>();
  const settle = (from: AiProviderSettings, provider: AiProviderId, typed?: Values): void => {
    forget();
    show(from, provider, typed);
  };
  const run = async (what: Doing): Promise<void> => {
    const answer = await send(actionOf(what, shown, values));
    if (answer?.kind === 'saved') {
      // Drops the key from the page as soon as it is stored.
      settle(answer.settings, id);
    } else if (answer?.kind === 'moved') {
      const before = [valuesOf(shown), ...tried];
      settle(answer.settings, id, mergedOver(stateIn(answer.settings, id), before, values));
    } else if (isLostSave(answer, what)) {
      lose({ ...values, key: '' });
    } else if (answer?.kind === 'invalid' && answer.fields.includes('key')) {
      // A new address needs the key again: its field is closed while a key is saved.
      setReplacing(true);
    }
  };
  return {
    ...state,
    ...sending,
    pick: (provider: AiProviderId) => {
      clear();
      settle(settings, provider);
    },
    type: (field: AiField, value: string) => {
      clear();
      setValues((now) => ({ ...now, [field]: value }));
    },
    keyOpen: shown.key === null || replacing,
    replace: setReplacing,
    run,
  };
}
export type ProviderForm = ReturnType<typeof useProviderForm>;
