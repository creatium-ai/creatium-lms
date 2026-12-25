'use client';

import { CompanySignUpBody, CompanySlug, RESERVED_COMPANY_SLUGS } from '@open-lms/contracts';
import { useEffect, useRef, type JSX } from 'react';
import { STANDARD_LOOK } from '../../_brand/palette';
import { leaveFor } from '../../_lms/leave';
import { MY_LMS_PATH } from '../../_lms/paths';
import type { RefusedLms } from '../../_lms/wanted-lms';
import type { EntryBrand } from '../../admin/_entry/BrandName';
import { AdminTheme } from '../../admin/_look/AdminTheme';
import { CompanyStep } from '../../admin/setup/CompanyStep';
import { Page } from '../../admin/setup/setup-styles';
import { stepsFor } from '../../admin/setup/steps';
import { COPY, PROBLEMS, type Problem } from './copy';
import { useNewLms, type NewLms } from './use-new-lms';

const IN_A_FIELD: readonly Problem[] = ['name', 'slug', 'reserved', 'taken', 'yours'];

const wrongIn = ({ problem }: NewLms, ...here: Problem[]): string | null =>
  problem && here.includes(problem) ? PROBLEMS[problem] : null;

const tryInstead = (slug: string, free: string): string =>
  RESERVED_COMPANY_SLUGS.has(slug)
    ? `This address can’t be used. Try ${free}.`
    : `This address is taken. Try ${free}.`;

/** One line about the address: what is wrong with it, or else what it will be. */
function aboutAddress(form: NewLms, host: string) {
  const { slug, alternative } = form.address;
  if ((form.problem === 'taken' || form.problem === 'reserved') && alternative) {
    return { wrong: tryInstead(slug, alternative) };
  }
  const wrong = wrongIn(form, 'slug', 'reserved', 'taken', 'yours');
  const hint = alternative ? tryInstead(slug, alternative) : `${host}/${slug}`;
  return { wrong, hint: wrong ? undefined : <span role="status">{hint}</span> };
}

/** After a press that was refused, the person is taken to the field that has to change. */
function useWrongField({ problem, busy }: NewLms) {
  const name = useRef<HTMLInputElement>(null);
  const address = useRef<HTMLInputElement>(null);
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy && problem && IN_A_FIELD.includes(problem)) {
      (problem === 'name' ? name : address).current?.focus();
    }
    wasBusy.current = busy;
  }, [busy, problem]);
  return { name, address };
}

export interface NewLmsWizardProps {
  product: EntryBrand;
  host: string;
  person: string;
  firstName: string | null;
  /** The picture a new LMS starts with. */
  standard: string | null;
  /** What could not be made a moment ago, to go on from. */
  refused?: RefusedLms;
}

/**
 * The first step of setup, before there is an LMS. Making it opens the usual setup inside the new
 * LMS, so no later step can save anything in the one the person came from.
 */
export function NewLmsWizard(props: NewLmsWizardProps): JSX.Element {
  const { product, host, standard, refused, ...who } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useNewLms(refused);
  const { problem, busy } = form;
  const field = useWrongField(form);
  return (
    <AdminTheme look={null}>
      <Page>
        <CompanyStep
          {...{ product, heading, busy }}
          {...who}
          logo={null}
          look={STANDARD_LOOK}
          picture={standard}
          steps={stepsFor(true)}
          busyLabel={COPY.creating}
          problem={problem && !IN_A_FIELD.includes(problem) ? PROBLEMS[problem] : null}
          name={{
            field: field.name,
            value: form.name,
            maxLength: CompanySignUpBody.shape.name.maxLength ?? undefined,
            wrong: wrongIn(form, 'name'),
            onChange: form.rename,
          }}
          address={{
            field: field.address,
            value: form.address.slug,
            maxLength: CompanySlug.maxLength ?? undefined,
            ...aboutAddress(form, host),
            onChange: form.address.edit,
          }}
          onBack={() => leaveFor(MY_LMS_PATH)}
          onSubmit={() => void form.create()}
        />
      </Page>
    </AdminTheme>
  );
}
