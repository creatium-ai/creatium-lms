'use client';

import { ChevronRightIcon, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { AdminIconName } from '../../../_menu/menu';
import { HELP_PATH } from '../../../_menu/settings-entries';
import { AdminIcon } from '../../../_ui/AdminIcon';
import * as R from '../../../_ui/settings-styles';
import { ASK, PAID, TITLE } from './copy';
import { RequestList } from './RequestList';
import { Panel, WayWords } from './styles';
import type { HelpView } from './view';
import { WriteTo } from './WriteTo';

interface WayProps {
  path: string;
  icon: AdminIconName;
  name: string;
  value?: string;
}

function Way({ path, icon, name, value }: WayProps): JSX.Element {
  return (
    <li>
      <R.RowLink href={`${HELP_PATH}/${path}`}>
        <R.RowTile>
          <AdminIcon name={icon} size={22} />
        </R.RowTile>
        <WayWords>
          <R.RowName>{name}</R.RowName>
          {value ? <R.RowValue>{value}</R.RowValue> : null}
        </WayWords>
        <R.RowArrow>
          <ChevronRightIcon size={20} />
        </R.RowArrow>
      </R.RowLink>
    </li>
  );
}

/** "Free" is only said beside something that is not. */
const Ways = ({ price }: { price?: string }): JSX.Element => (
  <R.Rows component="ul">
    <Way path="ask" icon="ask" name={ASK} value={price && 'Free'} />
    {price ? <Way path="paid" icon="lifeRing" name={PAID} value={price} /> : null}
  </R.Rows>
);

/** Where admins get help: a question to send, or the address where the LMS has no email. */
export function HelpScreen({ view }: { view: HelpView }): JSX.Element {
  const { writeTo, paid, requests } = view;
  return (
    <R.SettingsStack>
      <PageHeader title={TITLE} />
      {writeTo === undefined ? (
        <Ways price={paid?.price} />
      ) : (
        <Panel>
          <WriteTo address={writeTo} />
        </Panel>
      )}
      <RequestList requests={requests} />
    </R.SettingsStack>
  );
}
