'use client';

import type { LearnerThemeId, MailSettings, Setup } from '@open-lms/contracts';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type JSX, type RefObject } from 'react';
import type { BrandView } from '../../_api/brand';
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
import { SavedCompany } from './SavedCompany';
import * as S from './setup-styles';
import type { StepBase } from './StepFrame';
import { goTo, keptFrom, newLmsIn, screenFrom, stepsFor } from './steps';
import type { Kept, Screen, Step } from './steps';
import { useFinish } from './useFinish';
import { useName } from './useName';
import { useSetupBrand } from './useSetupBrand';

export interface SetupWizardProps {
  organisationId: string;
  /** This person in this company: only they are shown what the tab kept. */
  owner: string;
  initial: Setup;
  product: EntryBrand;
  brand: BrandView;
  canReadWebsite: boolean;
  /** The learner theme while none was picked. */
  fallback: LearnerThemeId;
  /** The learner theme's own picture. */
  standard: string | null;
  person: string;
  firstName: string | null;
  /** Where the company's people sign in. */
  address: string | null;
  mailReady: boolean;
  /** The name of the course in the address, after a reload. */
  courseTitle?: string;
  /** Without this right the people invited are not given a course. */
  canEnrol: boolean;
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

/** Once an account is saved here, invites are emailed. */
function useMail({ mail, mailReady }: SetupWizardProps) {
  const [settings, accept] = useState(mail);
  return { settings, accept, ready: mailReady || settings?.source === 'saved' };
}

function useWizard(props: SetupWizardProps) {
  const { organisationId, owner, initial } = props;
  const { saved, accept } = useSetup(initial);
  const params = useSearchParams();
  const mail = useMail(props);
  const isNew = newLmsIn(params) !== undefined;
  const steps = stepsFor(isNew, mail.settings !== null);
  const screen = screenFrom(params, saved, steps);
  // The address only has to survive a reload: it changes a moment after a click.
  const [kept, setKept] = useState<Kept>(() => ({ ...keptFrom(params), title: props.courseTitle }));
  const heading = useHeadingFocus(screen);
  const brand = useSetupBrand(owner, props.brand, props.fallback, screen === 'ready');
  const name = useName({ company: organisationId, owner, setup: saved, onSaved: accept });
  const invited = useInvited(owner);
  const finish = useFinish(organisationId, (setup) => {
    accept(setup);
    goTo('ready', kept);
  });
  const at = { screen, steps, isNew, kept, setKept, heading };
  return { ...at, saved, mail, brand, name, invited, finish };
}

/** The course for the people who are invited, when it can be given to them. */
const courseFor = ({ canEnrol }: SetupWizardProps, { course, title }: Kept) =>
  canEnrol && course && title ? { id: course, title } : null;

type StepProps = SetupWizardProps & { wizard: ReturnType<typeof useWizard> };

/** The way on and back from a step. */
const around = ({ product, wizard }: StepProps, step: Step): StepBase => {
  const { heading, steps, kept } = wizard;
  const at = steps.indexOf(step);
  const onNext = () => goTo(steps[at + 1] ?? 'ready', kept);
  const onBack = () => goTo(steps[at - 1] ?? step, kept);
  return { steps, product, heading, onBack, onSkip: onNext, onNext };
};

/** Before the brand of one more LMS comes its name. Otherwise setup starts here. */
function Brand(props: StepProps): JSX.Element {
  const { wizard, standard, person, firstName } = props;
  const { saved, isNew, kept, brand, name } = wizard;
  return (
    <BrandStep
      {...around(props, 'brand')}
      {...(isNew ? {} : { onBack: () => window.location.assign(ADMIN_HOME) })}
      onSkip={() => {
        brand.skip();
        name.skip();
        goTo('content', kept);
      }}
      {...{ brand, standard }}
      canReadWebsite={props.canReadWebsite}
      preview={{ company: saved.name, person, firstName }}
      name={saved.slug === null ? name : null}
    />
  );
}

function Content(props: StepProps): JSX.Element {
  const { wizard, organisationId } = props;
  const { steps, kept, setKept } = wizard;
  return (
    <ContentStep
      {...around(props, 'content')}
      organisationId={organisationId}
      start={kept.start}
      onStart={(start) => setKept({ start, course: null })}
      onDone={(next) => {
        setKept(next);
        goTo(steps[steps.indexOf('content') + 1] ?? 'ready', next);
      }}
    />
  );
}

function CurrentStep(props: StepProps): JSX.Element {
  const { wizard, organisationId, standard, person, firstName, address } = props;
  const { saved, screen, kept, heading, brand, name, finish, invited } = wizard;
  const preview = { company: saved.name, person, firstName };
  switch (screen) {
    case 'ready':
      return (
        <Ready
          {...{ heading, preview, standard, name, brand, kept, address }}
          given={invited.sent?.course}
        />
      );
    case 'people':
      return (
        <PeopleStep
          {...around(props, 'people')}
          {...{ organisationId, finish, invited, mailReady: wizard.mail.ready }}
          course={courseFor(props, kept)}
        />
      );
    case 'content':
      return <Content {...props} />;
    case 'company':
      return (
        <SavedCompany
          {...around(props, 'company')}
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
    // The steps wear the color too, from the moment it is picked.
    <AdminTheme look={wizard.brand.look}>
      <S.Page onClickCapture={guard}>
        {wizard.screen === 'email' && wizard.mail.settings ? (
          <EmailStep
            heading={wizard.heading}
            product={props.product}
            steps={wizard.steps}
            company={wizard.saved.name}
            initial={wizard.mail.settings}
            onSaved={wizard.mail.accept}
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
