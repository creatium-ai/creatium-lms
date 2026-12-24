'use client';

import { Lozenge, SectionCard } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { SignInProvider, SignInWays } from '../../../../../_auth/sign-in-ways';
import { VisuallyHidden } from '../../../../_ui/parts';
import * as C from '../_copy/providers';
import * as S from './styles';

function Way({ name, note }: { name: string; note: string }): JSX.Element {
  return (
    <S.Row>
      <S.TokenText>
        <S.Name>{name}</S.Name>
        <S.Facts>{note}</S.Facts>
      </S.TokenText>
      <Lozenge tone="info">{C.ON}</Lozenge>
    </S.Row>
  );
}

const ProviderItem = ({ alias, label }: SignInProvider): JSX.Element => (
  <Way name={label ?? alias} note={label === null ? C.STRAIGHT : C.shortName(alias)} />
);

/**
 * The ways to sign in that are switched on, to read only: they are changed in Keycloak, and the
 * LMS has no rights there.
 */
export function ProvidersCard({ ways }: { ways: SignInWays }): JSX.Element {
  return (
    <SectionCard title={C.TITLE} description={C.LEAD}>
      <S.Stack>
        {ways.kind === 'known' ? (
          <S.ShortRows aria-label={C.LIST_LABEL}>
            {ways.emailCode ? <Way name={C.EMAIL_CODE} note={C.EMAIL_CODE_NOTE} /> : null}
            {ways.password ? <Way name={C.PASSWORD} note={C.PASSWORD_NOTE} /> : null}
            {ways.providers.map((provider) => (
              <ProviderItem key={provider.alias} {...provider} />
            ))}
          </S.ShortRows>
        ) : null}
        <S.Prose>
          {ways.kind === 'unknown' ? <p>{C.UNKNOWN}</p> : null}
          <p>{C.WHERE}</p>
          <p>
            <a href={C.GUIDE_URL} target="_blank" rel="noopener noreferrer">
              {C.GUIDE}
              <VisuallyHidden> {C.NEW_TAB}</VisuallyHidden>
            </a>
          </p>
        </S.Prose>
      </S.Stack>
    </SectionCard>
  );
}
