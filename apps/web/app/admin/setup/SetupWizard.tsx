'use client';

import type { LearnerThemeId, Setup } from '@open-lms/contracts';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type JSX, type RefObject } from 'react';
import type { BrandView } from '../../_api/brand';
import { useBrand } from '../(shell)/brand/_screen/use-brand';
import type { EntryBrand } from '../_entry/BrandName';
import { AdminTheme } from '../_look/AdminTheme';
import { ADMIN_HOME } from '../_menu/menu';
import { useDoubleTapGuard } from '../_ui/useDoubleTapGuard';
import { BrandStep } from './BrandStep';
import { ContentStep } from './ContentStep';
import { rememberVisit } from './first-visit';
import { PeopleStep, useInvited } from './PeopleStep';
import { Ready } from './Ready';
import { SavedCompany } from './SavedCompany';
import * as S from './setup-styles';
import type { StepBase } from './StepFrame';
import { goTo, keptFrom, newLmsIn, screenFrom, stepsOf, type Kept, type Screen } from './steps';
import { useFinish } from './useFinish';
import { useName } from './useName';

export interface SetupWizardProps {
  organisationId: string;
  initial: Setup;
  product: EntryBrand;
  brand: BrandView;
  /** The learner theme while none was picked. */
  fallback: LearnerThemeId;
  /** The learner theme's own picture. */
  standard: string | null;
  person: string;
  firstName: string | null;
  /** Where the company's people sign in. */
  address: string | null;
  mailReady: boolean;
}

/** Reads out each new screen, without taking the focus on the first paint. */
function useHeadingFocus(screen: Screen): RefObject<HTMLHeadingElement | null> {
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef(screen);
  useEffect(() => {
    if (shown.current !== screen) {
      title.current?.focus();
    }
    shown.current = screen;
  }, [screen]);
  return title;
}

/** A page read again can arrive before or after an action's answer: the newer one counts. */
function useSetup(initial: Setup) {
  const [answer, setAnswer] = useState(initial);
  return { saved: answer.version > initial.version ? answer : initial, accept: setAnswer };
}

function useWizard(props: SetupWizardProps) {
  const { organisationId, initial } = props;
  const { saved, accept } = useSetup(initial);
  const params = useSearchParams();
  const screen = screenFrom(params, saved);
  const isNew = newLmsIn(params) !== undefined;
  // The address only has to survive a reload: it changes a moment after a click.
  const [kept, setKept] = useState(() => keptFrom(params));
  const heading = useHeadingFocus(screen);
  const brand = useBrand(props.brand, props.fallback);
  const name = useName(organisationId, saved, accept);
  const invited = useInvited();
  const finish = useFinish(organisationId, (setup) => {
    accept(setup);
    goTo('ready', kept);
  });
  /** Skip saves nothing, so what was only tried must not be kept either. */
  const forget = () => {
    brand.reset();
    name.reset();
  };
  return { saved, screen, isNew, kept, setKept, heading, brand, name, invited, finish, forget };
}

type Wizard = ReturnType<typeof useWizard>;

const between = (
  base: Pick<StepBase, 'steps' | 'product' | 'heading'>,
  back: Screen,
  on: Screen,
  kept: Kept,
): StepBase => ({
  ...base,
  onBack: () => goTo(back, kept),
  onSkip: () => goTo(on, kept),
  onNext: () => goTo(on, kept),
});

type StepProps = SetupWizardProps & { wizard: Wizard };

const stepsAround = ({ product, wizard }: StepProps, back: Screen, on: Screen): StepBase => {
  const { heading, isNew, kept } = wizard;
  return between({ steps: stepsOf(isNew), product, heading }, back, on, kept);
};

/** Before the brand of one more LMS comes its name. Otherwise setup starts here. */
function Brand(props: StepProps): JSX.Element {
  const { wizard, standard, person, firstName } = props;
  const { saved, isNew, kept, brand, name } = wizard;
  return (
    <BrandStep
      {...stepsAround(props, 'company', 'content')}
      {...(isNew ? {} : { onBack: () => window.location.assign(ADMIN_HOME) })}
      onSkip={() => {
        wizard.forget();
        goTo('content', kept);
      }}
      {...{ brand, standard }}
      preview={{ company: saved.name, person, firstName }}
      name={saved.slug === null ? name : null}
    />
  );
}

function CurrentStep(props: StepProps): JSX.Element {
  const { wizard, organisationId, standard, person, firstName, address, mailReady } = props;
  const { saved, screen, kept, heading, brand, name, finish, invited } = wizard;
  const preview = { company: saved.name, person, firstName };
  switch (screen) {
    case 'ready':
      return <Ready {...{ heading, preview, standard, brand, kept, address }} />;
    case 'people':
      return (
        <PeopleStep
          {...stepsAround(props, 'content', 'ready')}
          {...{ organisationId, finish, invited, mailReady }}
        />
      );
    case 'content':
      return (
        <ContentStep
          {...stepsAround(props, 'brand', 'people')}
          organisationId={organisationId}
          start={kept.start}
          onStart={(start) => wizard.setKept({ start, course: null })}
          onDone={(next) => {
            wizard.setKept(next);
            goTo('people', next);
          }}
        />
      );
    case 'company':
      return (
        <SavedCompany
          {...stepsAround(props, 'company', 'brand')}
          {...{ saved, name, brand, person, firstName, standard, address }}
        />
      );
    default:
      return <Brand {...props} />;
  }
}

export function SetupWizard(props: SetupWizardProps): JSX.Element {
  const { organisationId } = props;
  const wizard = useWizard(props);
  const guard = useDoubleTapGuard(wizard.screen);
  // Someone who came here on their own must not be brought back by Home.
  useEffect(() => rememberVisit(organisationId), [organisationId]);
  return (
    <AdminTheme look={null}>
      <S.Page onClickCapture={guard}>
        <CurrentStep key={wizard.screen} {...props} wizard={wizard} />
      </S.Page>
    </AdminTheme>
  );
}
