import { CheckIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { READ } from '../_copy/matrix';
import * as C from '../_copy/screen';
import { allowedTo } from '../_rules/shown';
import type { RoleChoice } from '../_state/address';
import * as S from './panel-styles';
import { Tag } from './Tag';

/** What whoever holds the role can do. The table under "More about roles" has what they cannot. */
export const Allowed = ({ role }: { role: RoleChoice }): JSX.Element => (
  <S.Lines aria-label={C.allowedLabel(role)}>
    {allowedTo(role).map(({ label, level }) => (
      <li key={label}>
        <span>{label}</span>
        {level === 'read' ? <Tag>{READ}</Tag> : <CheckIcon size={16} />}
      </li>
    ))}
  </S.Lines>
);
