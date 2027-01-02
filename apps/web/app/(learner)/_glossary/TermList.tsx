'use client';

import type { GlossaryTerm, MyGlossary } from '@open-lms/contracts';
import { Button, SearchField } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { GLOSSARY_COPY as C } from './copy';
import styles from './glossary.module.css';

/** With fewer, all of them are seen at once. */
const WORTH_SEARCHING = 6;

const holds =
  (search: string) =>
  ({ term, meaning }: GlossaryTerm): boolean =>
    `${term}\n${meaning}`.toLowerCase().includes(search);

function Mine({ mine }: Pick<MyGlossary, 'mine'>): JSX.Element | null {
  return mine.length === 0 ? null : (
    <section>
      <h3>{C.mine}</h3>
      <dl>
        {mine.map(({ id, term, meaning, declined }) => (
          <div key={id}>
            <dt>{term}</dt>
            <dd>{meaning}</dd>
            <dd>
              <small>{declined ? C.declined : C.waiting}</small>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Every term of the course with a search, and what this person suggested themselves. */
export function TermList(props: { glossary: MyGlossary; suggest: () => void }): JSX.Element {
  const { terms, mine, suggestions } = props.glossary;
  const [search, setSearch] = useState('');
  const shown = terms.filter(holds(search.trim().toLowerCase()));
  const empty = terms.length === 0 ? C.none : C.noMatch;
  return (
    <div className={styles.all}>
      {terms.length >= WORTH_SEARCHING ? (
        <SearchField
          aria-label={C.search}
          placeholder={C.search}
          value={search}
          onChange={setSearch}
        />
      ) : null}
      {shown.length > 0 ? (
        <dl>
          {shown.map(({ id, term, meaning }) => (
            <div key={id}>
              <dt>{term}</dt>
              <dd>{meaning}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <p role="status">{shown.length === 0 ? empty : null}</p>
      <Mine mine={mine} />
      {suggestions ? (
        <Button variant="secondary" onClick={props.suggest}>
          {C.suggest}
        </Button>
      ) : null}
    </div>
  );
}
