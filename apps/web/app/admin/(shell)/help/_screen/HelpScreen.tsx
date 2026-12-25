'use client';

import { ChevronRightIcon, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { HELP_PATH } from '../../../_menu/settings-entries';
import { AdminIcon } from '../../../_ui/AdminIcon';
import * as R from '../../../_ui/settings-styles';
import { ASK, TITLE } from './copy';
import { RequestList } from './RequestList';
import { Panel } from './styles';
import type { HelpView } from './view';
import { WriteTo } from './WriteTo';

function Ways(): JSX.Element {
  return (
    <R.Rows component="ul">
      <li>
        <R.RowLink href={`${HELP_PATH}/ask`}>
          <R.RowTile>
            <AdminIcon name="ask" size={22} />
          </R.RowTile>
          <R.RowWords>
            <R.RowName>{ASK}</R.RowName>
          </R.RowWords>
          <R.RowArrow>
            <ChevronRightIcon size={20} />
          </R.RowArrow>
        </R.RowLink>
      </li>
    </R.Rows>
  );
}

/** Where admins get help: a question to send, or the address where the LMS has no email. */
export function HelpScreen({ view: { writeTo, requests } }: { view: HelpView }): JSX.Element {
  return (
    <R.SettingsStack>
      <PageHeader title={TITLE} />
      {writeTo === undefined ? (
        <Ways />
      ) : (
        <Panel>
          <WriteTo address={writeTo} />
        </Panel>
      )}
      <RequestList requests={requests} />
    </R.SettingsStack>
  );
}
