'use client';

import type { LearnerThemeId, MailSettings, Setup } from '@open-lms/contracts';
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
import { EmailStep } from './EmailStep';
import { rememberVisit } from './first-visit';
import { PeopleStep, useInvited } from './PeopleStep';
import { Ready } from './Ready';
import * as S from './setup-styles';
import type { StepBase } from './StepFrame';
import { goTo, keptFrom, screenFrom, stepsFor, type Kept, type Screen, type Step } from './steps';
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
  /** The mail account, where the company may set it up itself. Without it there is no such step. */
  mail: MailSettings | null;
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
  const [mail, setMail] = useState(props.mail);
  const steps = stepsFor(mail !== null);
  const screen = screenFrom(params, saved, steps);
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
  return {
    saved,
    steps,
    mail,
    mailReady: props.mailReady || mail?.source === 'saved',
    setMail,
    screen,
    kept,
    setKept,
    heading,
    brand,
    name,
    invited,
    finish,
    forget,
  };
}

type Wizard = ReturnType<typeof useWizard>;

const between = (
  base: Pick<StepBase, 'product' | 'heading' | 'steps'>,
  back: Screen,
  on: Screen,
  kept: Kept,
): StepBase => ({
  ...base,
  onBack: () => goTo(back, kept),
  onSkip: () => goTo(on, kept),
  onNext: () => goTo(on, kept),
});

function CurrentStep({ wizard, ...props }: SetupWizardProps & { wizard: Wizard }): JSX.Element {
  const { saved, screen, steps, kept, heading, brand, name, finish } = wizard;
  const { organisationId, product, standard, person, firstName } = props;
  const preview = { company: saved.name, person, firstName };
  const people = { organisationId, finish, invited: wizard.invited, mailReady: wizard.mailReady };
  const to = (back: Screen, on: Screen) => between({ product, heading, steps }, back, on, kept);
  const nextTo = (step: Step, by: 1 | -1): Screen => steps[steps.indexOf(step) + by] ?? 'ready';
  switch (screen) {
    case 'ready':
      return <Ready {...{ heading, preview, standard, brand, kept }} address={props.address} />;
    case 'people':
      return <PeopleStep {...to(nextTo('people', -1), 'ready')} {...people} />;
    case 'content':
      return (
        <ContentStep
          {...to('brand', nextTo('content', 1))}
          organisationId={organisationId}
          start={kept.start}
          onStart={(start) => wizard.setKept({ start, course: null })}
          onDone={(next) => {
            wizard.setKept(next);
            goTo(nextTo('content', 1), next);
          }}
        />
      );
    default:
      return (
        <BrandStep
          {...to('brand', 'content')}
          onBack={() => window.location.assign(ADMIN_HOME)}
          onSkip={() => {
            wizard.forget();
            goTo('content', kept);
          }}
          {...{ brand, preview, standard }}
          name={saved.slug === null ? name : null}
        />
      );
  }
}

export function SetupWizard(props: SetupWizardProps): JSX.Element {
  const { organisationId } = props;
  const wizard = useWizard(props);
  const guard = useDoubleTapGuard(wizard.screen);
  // Someone who came here on their own must not be brought back by Home.
  useEffect(() => rememberVisit(organisationId), [organisationId]);
  return (
    // The steps wear the color too, from the moment it is picked.
    <AdminTheme look={wizard.brand.look}>
      <S.Page onClickCapture={guard}>
        {wizard.screen === 'email' && wizard.mail ? (
          <EmailStep
            heading={wizard.heading}
            product={props.product}
            steps={wizard.steps}
            company={wizard.saved.name}
            initial={wizard.mail}
            onSaved={wizard.setMail}
            onBack={() => goTo('content', wizard.kept)}
            onNext={() => goTo('people', wizard.kept)}
          />
        ) : (
          <CurrentStep key={wizard.screen} {...props} wizard={wizard} />
        )}
      </S.Page>
    </AdminTheme>
  );
}
