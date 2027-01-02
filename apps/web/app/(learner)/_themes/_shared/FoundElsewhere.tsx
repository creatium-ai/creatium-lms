import type { LearnerNotification, MyCompanyPolicy } from '@open-lms/contracts';
import { useEffect, useId, useState, type JSX, type ReactNode } from 'react';
import { GATE, MINE } from '../../../_policies/copy';
import { PolicyDialog, usePolicyReader, type PolicyReader } from '../../../_policies/PolicyDialog';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import { findElsewhere, type FoundElsewhere as Found } from '../../_client/found-elsewhere';
import { coursePath, INBOX_PATH } from '../../_ui/routes';
import styles from './found-lessons.module.css';
import { useLook } from './look';

type Answer = Found | 'failed' | null;

async function ask(words: string): Promise<Answer> {
  try {
    const result = await findElsewhere(words);
    return result.ok ? result.data : 'failed';
  } catch {
    return 'failed';
  }
}

export interface FoundElsewhereProps {
  /** What the lessons were found for; empty while they are looked for. */
  words: string;
  isSearching: boolean;
}

/**
 * Asked once the lessons are there: they come first, and wait for nothing. What was found stays
 * until the next answer, as the lessons do.
 */
function useFoundElsewhere({ words, isSearching }: FoundElsewhereProps): Answer {
  const [answer, setAnswer] = useState<Answer>(null);
  const isCleared = words === '' && !isSearching;
  useEffect(() => {
    let isCurrent = true;
    if (isCleared) {
      setAnswer(null);
    } else if (words !== '') {
      void ask(words).then((found) => isCurrent && setAnswer(found));
    }
    return () => {
      isCurrent = false;
    };
  }, [words, isCleared]);
  return isCleared ? null : answer;
}

/** One kind of what was found. Nothing of it: nothing is said. */
function Kind({ name, children }: { name: string; children: ReactNode[] }): JSX.Element | null {
  const { courses } = useLook();
  const heading = useId();
  if (children.length === 0) {
    return null;
  }
  return (
    <section className={courses.group} aria-labelledby={heading}>
      <div className={courses.groupHead}>
        <h2 id={heading}>{name}</h2>
      </div>
      <ul className={styles.lessons}>{children}</ul>
    </section>
  );
}

function NoticeRow({ item }: { item: LearnerNotification }): JSX.Element {
  const { courses } = useLook();
  return (
    <li className={styles.lesson}>
      <h3>
        <ShellLink href={item.courseId ? coursePath(item.courseId) : INBOX_PATH}>
          {item.title}
        </ShellLink>
      </h3>
      <p className={courses.status}>{item.message}</p>
    </li>
  );
}

interface PolicyProps {
  policy: MyCompanyPolicy;
  reader: PolicyReader;
}

/** A link opens the company's own page. A text is read here. */
function PolicyRow({ policy, reader }: PolicyProps): JSX.Element {
  return (
    <li className={styles.lesson}>
      <h3>
        {policy.url?.startsWith('https://') ? (
          <a href={policy.url} target="_blank" rel="noopener noreferrer">
            {policy.title} <VisuallyHidden>{GATE.opens}</VisuallyHidden>
          </a>
        ) : (
          <button type="button" className={styles.read} onClick={() => reader.read(policy)}>
            {policy.title}
          </button>
        )}
      </h3>
    </li>
  );
}

/** Under the lessons: the notifications and company policies with the same words. */
export function FoundElsewhere(props: FoundElsewhereProps): JSX.Element | null {
  const { courses } = useLook();
  const reader = usePolicyReader();
  const found = useFoundElsewhere(props);
  if (found === null || found === 'failed') {
    return (
      found && <p className={courses.status}>Notifications and policies could not be searched.</p>
    );
  }
  return (
    <>
      <Kind name="Notifications">
        {found.notifications.map((item) => (
          <NoticeRow key={item.id} item={item} />
        ))}
      </Kind>
      <Kind name={MINE.title}>
        {found.policies.map((policy) => (
          <PolicyRow key={policy.id} {...{ policy, reader }} />
        ))}
      </Kind>
      <PolicyDialog reader={reader} />
    </>
  );
}
