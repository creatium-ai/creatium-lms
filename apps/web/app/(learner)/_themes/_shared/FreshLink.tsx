import { useCopy } from '@open-lms/maker-ui';
import { useId, type JSX, type Ref } from 'react';
import { CALENDAR_COPY as COPY } from './calendar-copy';
import { Press } from './Press';
import styles from './calendar-link.module.css';

interface FreshLinkProps {
  url: string;
  next: Ref<HTMLButtonElement>;
  tell: (problem: string | null) => void;
}

/** The link while it can still be read. Where the browser will not copy it, the person can. */
export function FreshLink({ url, next, tell }: FreshLinkProps): JSX.Element {
  const once = useId();
  const { copied, copy } = useCopy({
    onCopied: () => tell(null),
    onError: () => tell(COPY.notCopied),
  });
  return (
    <div className={styles.fresh}>
      <p id={once}>{COPY.once}</p>
      <div className={styles.link}>
        <input
          readOnly
          type="text"
          value={url}
          aria-label={COPY.field}
          aria-describedby={once}
          onFocus={({ target }) => target.select()}
        />
        <Press
          ref={next}
          solid
          label={copied ? COPY.copied : COPY.copy}
          onPress={() => void copy(url)}
        />
      </div>
    </div>
  );
}
