'use client';

import type { PaidSupport } from '@open-lms/contracts';
import { CheckIcon, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { SettingsStack } from '../../../_ui/settings-styles';
import { TALK_PATH } from './about';
import { BackToHelp } from './BackToHelp';
import { PAID } from './copy';
import * as S from './styles';

/** What paid support holds and costs. "Talk to us" opens the form: nothing is paid here. */
export function PaidScreen({ paid: { price, includes } }: { paid: PaidSupport }): JSX.Element {
  return (
    <SettingsStack>
      <PageHeader breadcrumbs={<BackToHelp />} title={PAID} />
      <S.Panel>
        <S.SectionTitle>What’s included</S.SectionTitle>
        <S.Included>
          {includes.map((line) => (
            <S.IncludedLine key={line}>
              <span aria-hidden="true">
                <CheckIcon size={14} />
              </span>
              {line}
            </S.IncludedLine>
          ))}
        </S.Included>
        <S.Foot>
          <S.Price>{price}</S.Price>
          <S.MainLink href={TALK_PATH}>Talk to us</S.MainLink>
        </S.Foot>
      </S.Panel>
    </SettingsStack>
  );
}
