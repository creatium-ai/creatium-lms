'use client';

import { AppLanguage } from '@open-lms/contracts';
import { Notice, SectionCard, Select } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useTexts } from '../../../../../_language/LanguageProvider';
import { ENGLISH, LANGUAGES } from '../../../../../_language/languages';
import { useChoice } from '../../../../../_language/use-choice';
import { LANGUAGE_WORDS } from '../../../../../_language/words';
import { readLanguageAction, saveLanguageAction } from './actions';

const WAYS = { save: saveLanguageAction, read: readLanguageAction };

export interface LanguageCardProps {
  offered: readonly AppLanguage[];
  /** Null while nobody has chosen one: that is English. */
  company: AppLanguage | null;
}

/** The language of everyone in the company who has not chosen their own. It saves at once. */
export function LanguageCard({ offered, company }: LanguageCardProps): JSX.Element {
  const C = useTexts(LANGUAGE_WORDS);
  const { choice, said, choose } = useChoice(company ?? ENGLISH, WAYS);
  const isWrong = said === 'failed' || said === 'unsure';
  return (
    <SectionCard title={C.title} description={C.companyNote}>
      <Select
        aria-label={C.title}
        placeholder={C.placeholder}
        options={offered.map((code) => ({ value: code, label: LANGUAGES[code].name }))}
        value={choice}
        onChange={(value) => void choose(AppLanguage.parse(value))}
        hint={choice === ENGLISH ? undefined : C.partly}
      />
      <div role="status">{said && !isWrong ? C[said] : null}</div>
      <div role="alert">{isWrong ? <Notice tone="warning">{C[said]}</Notice> : null}</div>
    </SectionCard>
  );
}

/** The saved one could not be read, so there is nothing safe to change. */
export function LanguageNotRead(): JSX.Element {
  const C = useTexts(LANGUAGE_WORDS);
  return (
    <SectionCard title={C.title}>
      <Notice tone="warning">{C.notRead}</Notice>
    </SectionCard>
  );
}
