import type { Setup } from '@open-lms/contracts';
import type { JSX, ReactNode } from 'react';
import { leaveFor } from '../../_lms/leave';
import { MY_LMS_PATH } from '../../_lms/paths';
import type { BrandDraft } from '../(shell)/brand/_screen/use-brand';
import { CompanyStep } from './CompanyStep';
import { BRAND } from './copy';
import { allNotSaved } from './not-saved';
import type { StepBase } from './StepFrame';
import type { NameDraft } from './useName';

interface SavedCompanyProps extends Omit<StepBase, 'onBack'> {
  saved: Setup;
  name: NameDraft;
  brand: BrandDraft;
  person: string;
  firstName: string | null;
  standard: string | null;
  /** Where the company's people sign in. */
  address: string | null;
}

/** Why the name was not saved, and that Skip does not lose it. */
const whyNot = (name: NameDraft): ReactNode =>
  name.problem && (
    <>
      {name.problem} {name.notSaved ? BRAND.skipKeeps(allNotSaved(name)) : null}
    </>
  );

/** The first step again, once the LMS is there. It can change its name and never makes another. */
export function SavedCompany(props: SavedCompanyProps): JSX.Element {
  const { saved, name, brand, standard, address, onNext, onSkip, ...step } = props;
  const save = async () => {
    if (await name.save()) {
      onNext();
    }
  };
  return (
    <CompanyStep
      {...step}
      logo={brand.pictures.logo}
      look={brand.look}
      picture={brand.pictures.background ?? standard}
      name={{
        value: name.typed,
        wrong: name.bad ? BRAND.badName : null,
        field: name.field,
        onChange: name.type,
      }}
      address={{ value: saved.slug ?? '', hint: address?.replace(/^https?:\/\//, '') }}
      busy={name.busy}
      problem={whyNot(name)}
      onBack={() => leaveFor(MY_LMS_PATH)}
      onSkip={() => {
        name.skip();
        onSkip();
      }}
      onSubmit={() => void save()}
    />
  );
}
