import type { MyBadge } from '@open-lms/contracts';
import { ConfirmDialog, useCopy } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { publicPagePath } from '../../../_badges/public-page';
import { VisuallyHidden } from '../../../admin/_ui/parts';
import { PAGE_COPY as COPY, TURN_OFF } from './badge-page-copy';
import { useLook } from './look';
import { useBadgePage, type BadgePageState } from './use-badge-page';
import styles from './badge-page.module.css';

type Of = Pick<MyBadge, 'id' | 'name'>;

interface LinksProps {
  name: string;
  pageKey: string;
  tell: BadgePageState['tell'];
}

/** Where the page is, for its owner to look at and to pass on. */
function Links({ name, pageKey, tell }: LinksProps): JSX.Element {
  const { settings } = useLook();
  const { copied, copy } = useCopy({
    onCopied: () => tell(null),
    onError: () => tell(COPY.notCopied),
  });
  const path = publicPagePath(pageKey);
  return (
    <span className={styles.links}>
      <button
        type="button"
        className={settings.download}
        onClick={() => void copy(new URL(path, window.location.href).href)}
      >
        {copied ? COPY.copied : COPY.copy} <VisuallyHidden>{name}</VisuallyHidden>
      </button>
      <a className={settings.download} href={path} target="_blank" rel="noopener noreferrer">
        {COPY.open}{' '}
        <VisuallyHidden>
          {name} {COPY.opens}
        </VisuallyHidden>
      </a>
    </span>
  );
}

/** Whether anyone may see this badge. Off at first, and only its owner turns it on. */
export function BadgePage({ id, name, first }: Of & { first: string | null }): JSX.Element {
  const { settings } = useLook();
  const page = useBadgePage(id, first);
  const [asks, setAsks] = useState(false);
  const { pageKey, busy, said, problem } = page;
  const isOn = pageKey !== null;
  const change = (): void => (isOn ? setAsks(true) : void page.turnOn());
  const turnOff = (): void => void page.turnOff().then(() => setAsks(false));
  return (
    <span>
      <label className={settings.share}>
        <input
          type="checkbox"
          role="switch"
          aria-label={`${COPY.turnOn}: ${name}`}
          checked={isOn}
          // Not `disabled`, which would drop the keyboard focus from the switch just used.
          aria-disabled={busy}
          onChange={() => (busy ? undefined : change())}
        />
        {COPY.turnOn}
      </label>
      {isOn ? <Links name={name} pageKey={pageKey} tell={page.tell} /> : null}
      <span role="status" className={settings.note}>
        {said}
      </span>
      <span role="alert" className={settings.note}>
        {problem}
      </span>
      <ConfirmDialog
        {...TURN_OFF}
        open={asks}
        tone="danger"
        loading={busy}
        onConfirm={turnOff}
        onClose={() => setAsks(false)}
      />
    </span>
  );
}
