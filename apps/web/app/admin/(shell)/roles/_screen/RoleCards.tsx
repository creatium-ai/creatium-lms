'use client';

import type { Role } from '@open-lms/contracts';
import { ChevronDownIcon } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { isGiven, roleLabel } from '../../people/_copy/roles';
import { MATRIX, type Level, type MatrixRow } from '../_copy/matrix';
import * as C from '../_copy/screen';
import { tabRoles } from '../_rules/shown';
import type { RoleCount } from '../_state/load';
import { Held } from './Held';
import * as S from './RoleCards.styles';

interface RoleCardProps {
  name: string;
  /** What the role is for, in one line. */
  line: string;
  /** "2 people", or "Everyone" when those who can learn could not be counted. */
  who: string;
  levelOf: (row: MatrixRow) => Level;
  /** The role that may do everything, on teal. */
  lead?: boolean;
}

/** One role: its name, what it is for and how many hold it. A click shows all it may do. */
function RoleCard({ name, line, who, levelOf, lead = false }: RoleCardProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const can = MATRIX.filter((row) => levelOf(row) !== 'none').length;
  return (
    <S.RoleCard component="li">
      <S.Heading>
        <S.Toggle
          type="button"
          data-lead={lead || undefined}
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen(!open)}
        >
          <S.Name>{name}</S.Name>
          <S.Line>{line}</S.Line>
          <S.Count>
            {who}
            <VisuallyHidden>, {C.canDo(can, MATRIX.length)}</VisuallyHidden>
          </S.Count>
          <S.Turn aria-hidden="true">
            <ChevronDownIcon size={20} />
          </S.Turn>
        </S.Toggle>
      </S.Heading>
      <S.Allowed id={panel} hidden={!open} aria-label={C.allowedLabel(name)}>
        {MATRIX.map((row) => (
          <li key={row.label}>
            <span>{row.label}</span>
            <Held level={levelOf(row)} inWords />
          </li>
        ))}
      </S.Allowed>
    </S.RoleCard>
  );
}

const learnerLevel = (row: MatrixRow): Level => (row.everyone ? 'all' : 'none');
const whoHas = (counts: readonly RoleCount[], role: Role): string =>
  C.countText(counts.find((entry) => entry.role === role));

export interface RoleCardsProps {
  counts: readonly RoleCount[];
  learners: number | null;
}

/** A card per role, strongest first; the auditor, whom nobody can be made here, comes last. */
export function RoleCards({ counts, learners }: RoleCardsProps): JSX.Element {
  const cards = (role: Role): JSX.Element => (
    <RoleCard
      key={role}
      name={roleLabel(role)}
      line={C.roleLine(role)}
      who={whoHas(counts, role)}
      levelOf={(row) => row.cells[role]}
      lead={role === 'admin'}
    />
  );
  const roles = tabRoles(counts);
  return (
    <S.Cards aria-label={C.TABLE_TITLE}>
      {roles.filter(isGiven).map(cards)}
      <RoleCard
        name={C.LEARNER}
        line={C.LEARNER_LINE}
        who={C.learnerText(learners)}
        levelOf={learnerLevel}
      />
      {roles.filter((role) => !isGiven(role)).map(cards)}
    </S.Cards>
  );
}
