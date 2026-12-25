'use client';

import { InfoIcon, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import * as S from './ServerOff.styles';

/** In place of the switches while the server has assistants off: none of them would do a thing. */
export const ServerOff = (): JSX.Element => (
  <Notice icon={<InfoIcon />}>
    <S.Title>Assistants are off on this server</S.Title>
    Ask the person who runs it to turn them on. Then you choose which ones learners can use here.
  </Notice>
);
