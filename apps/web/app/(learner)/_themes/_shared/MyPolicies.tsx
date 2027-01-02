'use client';

import type { MyCompanyPolicy } from '@open-lms/contracts';
import type { JSX } from 'react';
import { acceptedText, GATE, MINE } from '../../../_policies/copy';
import { PolicyDialog, usePolicyReader, type PolicyReader } from '../../../_policies/PolicyDialog';
import { useDayText } from '../../../_policies/useDayText';
import { VisuallyHidden } from '../../../admin/_ui/parts';
import { useLook } from './look';

interface ReadProps {
  policy: MyCompanyPolicy;
  reader: PolicyReader;
}

/** A link opens the company's own page. A text is read here. */
function Read({ policy, reader }: ReadProps): JSX.Element {
  const { settings, ui } = useLook();
  const className = `${ui.button} ${settings.quiet} ${settings.action}`;
  return policy.url?.startsWith('https://') ? (
    <a className={className} href={policy.url} target="_blank" rel="noopener noreferrer">
      {MINE.read}
      <VisuallyHidden>
        {policy.title} {GATE.opens}
      </VisuallyHidden>
    </a>
  ) : (
    <button type="button" className={className} onClick={() => reader.read(policy)}>
      {MINE.read}
      <VisuallyHidden>{policy.title}</VisuallyHidden>
    </button>
  );
}

/** The company's policies, and when the person accepted them. */
export function MyPolicies({ items }: { items: readonly MyCompanyPolicy[] }): JSX.Element {
  const { myLms: styles, connectors, ui } = useLook();
  const reader = usePolicyReader();
  const dayOf = useDayText();
  return (
    <section className={styles.panel} aria-label={MINE.title}>
      <div className={styles.head}>
        <h2>{MINE.title}</h2>
      </div>
      <ul className={connectors.list}>
        {items.map((policy) => (
          <li key={policy.id} className={connectors.row}>
            <span className={ui.text}>
              <b>{policy.title}</b>
              {policy.acceptedAt === null ? null : <span>{acceptedText(policy, dayOf)}</span>}
            </span>
            <Read policy={policy} reader={reader} />
          </li>
        ))}
      </ul>
      <PolicyDialog reader={reader} />
    </section>
  );
}
