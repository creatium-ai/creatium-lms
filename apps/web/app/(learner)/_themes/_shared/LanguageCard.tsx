'use client';

import type { AppLanguage } from '@open-lms/contracts';
import { useId, type JSX } from 'react';
import { useTexts } from '../../../_language/LanguageProvider';
import { ENGLISH, LANGUAGES } from '../../../_language/languages';
import { useChoice, type Choice } from '../../../_language/use-choice';
import { LANGUAGE_WORDS } from '../../../_language/words';
import { MY_LANGUAGE } from '../../_client/my-settings';
import type { LanguageSetting } from '../types';
import { useLook } from './look';

interface OptionProps {
  group: string;
  label: string;
  /** The language the label is in. */
  lang?: AppLanguage;
  checked: boolean;
  onChoose: () => void;
}

function Option({ group, label, lang, checked, onChoose }: OptionProps): JSX.Element {
  const { settings } = useLook();
  return (
    <label className={settings.share}>
      <input type="radio" name={group} checked={checked} onChange={onChoose} />
      <span lang={lang}>{label}</span>
    </label>
  );
}

/** The language of the person's pages. It saves at once. */
export function LanguageCard({ offered, own, company }: LanguageSetting): JSX.Element {
  const { myLms: card, settings } = useLook();
  const C = useTexts(LANGUAGE_WORDS);
  const group = useId();
  const { choice, said, choose } = useChoice(own, MY_LANGUAGE);
  const option = (value: Choice) => ({
    group,
    checked: choice === value,
    onChoose: () => void choose(value),
  });
  const likeCompany = C.likeCompany(LANGUAGES[company ?? ENGLISH].name);
  const isWrong = said === 'failed' || said === 'unsure';
  return (
    <section className={card.panel} aria-label={C.title}>
      <div className={card.head}>
        <h2>{C.title}</h2>
      </div>
      <div role="radiogroup" aria-label={C.title}>
        <Option label={likeCompany} {...option(null)} />
        {offered.map((code) => (
          <Option key={code} label={LANGUAGES[code].name} lang={code} {...option(code)} />
        ))}
      </div>
      {(choice ?? company ?? ENGLISH) === ENGLISH ? null : <p>{C.partly}</p>}
      <p role="status" className={settings.note}>
        {said && !isWrong ? C[said] : null}
      </p>
      <p role="alert" className={settings.note}>
        {isWrong ? C[said] : null}
      </p>
    </section>
  );
}
