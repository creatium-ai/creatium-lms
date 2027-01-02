'use client';

import type { NoticeChoices } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { refreshAfterChange } from '../../../_update/old-page';
import { saveNoticeChoice } from '../../_client/notice-choices';
import { useLook } from './look';
import { NOTICES_COPY as COPY, switchesOf, whyNotSaved, type NoticeSwitch } from './notice-copy';

type Items = NoticeChoices['items'];

function useNoticeChoices(given: Items) {
  const router = useRouter();
  const [read, setRead] = useState(given);
  const [items, setItems] = useState(given);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The page was read anew, also after a change in another window.
  if (given !== read) {
    setRead(given);
    setItems(given);
  }
  const turn = async ({ notice, channel, on }: NoticeSwitch): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const saved = await saveNoticeChoice({ notice, channel, on: !on });
    setBusy(false);
    if (!saved.ok) {
      setProblem(whyNotSaved(saved.failure));
      return;
    }
    setItems(saved.data.items);
    refreshAfterChange(router);
  };
  return { switches: switchesOf(items), busy, problem, turn };
}

/** Which emails and phone alerts the person gets, of those their company sends. */
export function NoticeSwitches({ items }: { items: Items }): JSX.Element | null {
  const { myLms: card, settings } = useLook();
  const { switches, busy, problem, turn } = useNoticeChoices(items);
  if (switches.length === 0) {
    return null;
  }
  return (
    <section className={card.panel} aria-label={COPY.title}>
      <div className={card.head}>
        <h2>{COPY.title}</h2>
        <span className={settings.lead}>{COPY.always}</span>
      </div>
      {switches.map((one) => (
        <label key={`${one.notice} ${one.channel}`} className={settings.share}>
          <input
            type="checkbox"
            role="switch"
            checked={one.on}
            // Not `disabled`, which would drop the keyboard focus from the switch just used.
            aria-disabled={busy}
            onChange={() => (busy ? undefined : void turn(one))}
          />
          {one.label}
        </label>
      ))}
      <p role="alert" className={settings.note}>
        {problem}
      </p>
    </section>
  );
}
