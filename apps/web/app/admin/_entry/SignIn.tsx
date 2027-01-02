'use client';

import { Button, TextField } from '@open-lms/maker-ui';
import { usePathname } from 'next/navigation';
import { Suspense, use, useRef, useState, type JSX, type ReactNode, type SubmitEvent } from 'react';
import type { SignInProvider, SignInWays } from '../../_auth/sign-in-ways';
import { JOIN_LINK } from '../../_join/copy';
import { useTexts } from '../../_language/LanguageProvider';
import { keepQuery } from '../_ui/StateActions';
import { SIGN_UP_PATH } from './copy';
import type { EntryBrand } from './BrandName';
import { ByWidth } from './ByWidth';
import { EntryPage } from './EntryPage';
import * as S from './entry-styles';
import { GoogleMark } from './GoogleMark';
import { GoogleWay, type Offered } from './GoogleWay';
import { LockMark } from './LockMark';
import type { SignInWords } from './sign-in-words';
import { ENTRY_WORDS } from './words';

const GOOGLE = 'google';

/** Straight to a sign-in of the company's own. It needs no email first. */
function ProviderButton({ alias, label, short }: SignInProvider & { short: boolean }): JSX.Element {
  const C = useTexts(ENTRY_WORDS);
  const google = alias === GOOGLE;
  const companyName = short ? C.sso : (label ?? alias);
  const Choice = google || short ? Button : S.NamedProvider;
  return (
    <Choice
      type="submit"
      variant="secondary"
      size="lg"
      name="provider"
      value={alias}
      title={label ?? undefined}
      startIcon={google ? <GoogleMark /> : <LockMark />}
    >
      {google ? C.google : companyName}
    </Choice>
  );
}

/**
 * A form of their own, so an email typed above is not sent along. With one company sign-in,
 * "SSO" says enough. With more, each needs its own name, in full.
 */
function OtherWays(props: OtherWaysProps): JSX.Element | null {
  const C = useTexts(ENTRY_WORDS);
  const { path, returnTo } = props;
  const ways = use(props.ways);
  const google = use(props.google);
  const providers = ways.kind === 'known' ? ways.providers : [];
  if (providers.length === 0) {
    return null;
  }
  const short = providers.filter(({ alias }) => alias !== GOOGLE).length === 1;
  return (
    <form action={path} method="get" onSubmit={keepQuery}>
      <input type="hidden" name="returnTo" value={returnTo} />
      {google ? null : <S.Or>{C.or}</S.Or>}
      <S.Ways data-short={short || undefined}>
        {providers.map((provider) => (
          <ProviderButton key={provider.alias} {...provider} short={short} />
        ))}
      </S.Ways>
    </form>
  );
}

export interface SignInProps extends Offered {
  brand: EntryBrand;
  /** Where the form goes: the route that starts sign-in at Keycloak. */
  path: string;
  /** A learner has no setup to start, and gets the learner's words. */
  learner?: boolean;
  /** Companies sign up by themselves here, so a phone says so too. */
  companies?: boolean;
  /** Where people with a work address join this company by themselves, when it has that on. */
  joinAt?: string;
  /** The install's own heading and line, in place of the usual ones. */
  own?: SignInWords;
  /** What this install offers. It appears when Keycloak has answered. */
  ways: Promise<SignInWays>;
}

interface WordsProps {
  ways: Promise<SignInWays>;
  usual: string;
  code: string;
}

function KnownWords({ ways: asked, usual, code }: WordsProps): string {
  const ways = use(asked);
  return ways.kind === 'known' && ways.emailCode ? code : usual;
}

/** Only the words wait for Keycloak, so nothing that was typed is lost when it answers. */
function Words(props: WordsProps): JSX.Element {
  return (
    <Suspense fallback={props.usual}>
      <KnownWords {...props} />
    </Suspense>
  );
}

/**
 * In the form of the email, so what was typed goes along. Everybody sees it: the page cannot know
 * who has a password, and must not say so.
 */
function PasswordInstead({ ways: asked }: Pick<SignInProps, 'ways'>): JSX.Element | null {
  const ways = use(asked);
  const C = useTexts(ENTRY_WORDS);
  const offered = ways.kind === 'known' && ways.emailCode && ways.password && ways.passwordFirst;
  return offered ? (
    <Button type="submit" variant="tertiary" name="usePassword" value="1">
      {C.usePassword}
    </Button>
  ) : null;
}

interface OtherWaysProps extends Omit<
  SignInProps,
  'brand' | 'learner' | 'companies' | 'joinAt' | 'own'
> {
  returnTo: string;
}

function SetupInstead({ companies }: Pick<SignInProps, 'companies'>): JSX.Element {
  const C = useTexts(ENTRY_WORDS);
  return (
    <>
      <ByWidth wide={C.noAccount} phone={companies ? C.noAccount : C.phoneNoAccount} />{' '}
      <S.FootLink href={SIGN_UP_PATH}>
        <ByWidth wide={C.signUp} phone={companies ? C.signUp : C.phoneSignUp} />
      </S.FootLink>
    </>
  );
}

function NoAccount({ joinAt }: Pick<SignInProps, 'joinAt'>): ReactNode {
  const C = useTexts(ENTRY_WORDS);
  return joinAt ? (
    <>
      {JOIN_LINK.before} <S.FootLink href={joinAt}>{JOIN_LINK.link}</S.FootLink>
    </>
  ) : (
    C.learnerNoAccount
  );
}

/** Only what is no email at all is stopped. An empty one is asked for on the next page. */
function useEmailCheck() {
  const input = useRef<HTMLInputElement>(null);
  const [isWrong, setWrong] = useState(false);
  const onSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    if (input.current?.validity.typeMismatch) {
      event.preventDefault();
      setWrong(true);
      input.current.focus();
      return;
    }
    keepQuery(event);
  };
  return { input, isWrong, onSubmit, forget: () => setWrong(false) };
}

/**
 * The sign-in page, for a signed-out person on any address of the LMS. It comes back to that
 * address. Keycloak asks for the password or the emailed code, so neither is typed here.
 */
export function SignIn(props: SignInProps): JSX.Element {
  const C = useTexts(ENTRY_WORDS);
  const { brand, path, learner = false, companies, joinAt, own = {}, ways, google } = props;
  const returnTo = usePathname();
  const { input, isWrong, onSubmit, forget } = useEmailCheck();
  const words = { ...(learner && { lead: C.learnerLead }), ...own };
  return (
    <EntryPage brand={brand} label={C.signIn} {...words}>
      <form action={path} method="post" noValidate onSubmit={onSubmit}>
        <input type="hidden" name="returnTo" value={returnTo} />
        <TextField
          ref={input}
          size="lg"
          type="email"
          name="email"
          label={<Words ways={ways} usual={C.email} code={C.codeEmail} />}
          placeholder={C.placeholder}
          autoComplete="email"
          error={isWrong ? <span role="alert">{C.emailWrong}</span> : undefined}
          onChange={forget}
        />
        <Button type="submit" size="lg" fullWidth>
          <Words ways={ways} usual={C.next} code={C.sendCode} />
        </Button>
        <Suspense fallback={null}>
          <PasswordInstead ways={ways} />
        </Suspense>
      </form>
      <GoogleWay google={google} />
      <Suspense fallback={null}>
        <OtherWays path={path} returnTo={returnTo} ways={ways} google={google} />
      </Suspense>
      <S.Foot>
        {learner ? <NoAccount joinAt={joinAt} /> : <SetupInstead companies={companies} />}
      </S.Foot>
    </EntryPage>
  );
}
