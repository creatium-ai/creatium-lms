'use client';

import type { PriorLearning as Item } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { AddDialog } from '../../../_prior-learning/AddDialog';
import { PRIOR, stateText } from '../../../_prior-learning/copy';
import { Given } from '../../../_prior-learning/Details';
import { MineDialog } from '../../../_prior-learning/MineDialog';
import { refreshAfterChange } from '../../../_update/old-page';
import { VisuallyHidden } from '../../../admin/_ui/parts';
import { useLook } from './look';
import styles from './calendar-link.module.css';

interface Opened {
  id: string;
  problem: string | null;
}

/** Which dialog is open. What it shows is always what the page was given last. */
function useDialogs(items: readonly Item[]) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [opened, setOpened] = useState<Opened | null>(null);
  const changed = (): void => refreshAfterChange(router);
  return {
    adding,
    setAdding,
    opened,
    shown: items.find(({ id }) => id === opened?.id),
    open: (id: string) => setOpened({ id, problem: null }),
    close: () => setOpened(null),
    changed,
    // With a file that did not arrive it opens, so that the file can be sent again.
    added: (id: string, problem: string | null) => {
      setAdding(false);
      setOpened(problem === null ? null : { id, problem });
      changed();
    },
  };
}

function List({ items, open }: { items: readonly Item[]; open: (id: string) => void }) {
  const { connectors, settings, ui } = useLook();
  return (
    <ul className={connectors.list}>
      {items.map((item) => (
        <li key={item.id} className={connectors.row}>
          <span className={ui.text}>
            <b>{item.title}</b>
            <span>
              <Given item={item} />
            </span>
            <span>{stateText(item)}</span>
          </span>
          <button
            type="button"
            className={`${ui.button} ${settings.quiet} ${settings.action}`}
            onClick={() => open(item.id)}
          >
            {PRIOR.open} <VisuallyHidden>{item.title}</VisuallyHidden>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Mine({ items }: { items: readonly Item[] }): JSX.Element {
  const { ui } = useLook();
  const { adding, setAdding, opened, shown, open, close, changed, added } = useDialogs(items);
  return (
    <>
      {items.length > 0 ? <List items={items} open={open} /> : null}
      <div className={styles.actions}>
        <button
          type="button"
          className={`${ui.button} ${styles.press}`}
          onClick={() => setAdding(true)}
        >
          {PRIOR.add}
        </button>
      </div>
      {adding ? <AddDialog onAdded={added} onClose={() => setAdding(false)} /> : null}
      {opened && shown ? (
        <MineDialog
          key={opened.id}
          item={shown}
          problem={opened.problem}
          onChanged={changed}
          onClose={close}
        />
      ) : null}
    </>
  );
}

/** The certificates a person earned elsewhere, apart from the ones of this LMS. */
export function PriorLearning({ items }: { items: readonly Item[] | 'failed' }): JSX.Element {
  const { myLms, settings } = useLook();
  return (
    <section className={myLms.panel} aria-label={PRIOR.title}>
      <div className={myLms.head}>
        <h2>{PRIOR.title}</h2>
      </div>
      {items === 'failed' ? (
        <p role="status" className={settings.note}>
          {PRIOR.failed}
        </p>
      ) : (
        <>
          <p className={styles.about}>{PRIOR.about}</p>
          <Mine items={items} />
        </>
      )}
    </section>
  );
}
