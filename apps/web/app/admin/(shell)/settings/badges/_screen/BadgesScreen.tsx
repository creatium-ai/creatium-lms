'use client';

import { BADGE_LIMITS, type Badge, type BrandLook } from '@open-lms/contracts';
import { Button, EmptyState, Lozenge, PlusIcon } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { BadgePicture } from '../../../../../_badges/BadgePicture';
import { badgePictureAddress } from '../../../../../_badges/picture-address';
import type { ListProblem } from '../../../../_list/problem';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { AdminIcon } from '../../../../_ui/AdminIcon';
import { SettingsPageTop, SettingsStack } from '../../../../_ui/settings';
import type { ShellEntry } from '../../../../_ui/shell-model';
import * as Rows from '../../sign-in/_screen/styles';
import * as C from '../_copy';
import * as S from './styles';

interface BadgesScreenProps {
  entry: ShellEntry;
  colors: BrandLook;
  view: { items: readonly Badge[] } | { problem: ListProblem };
}

function BadgeRow({ badge, colors }: { badge: Badge; colors: BrandLook }): JSX.Element {
  return (
    <Rows.Row>
      <S.Beside>
        <BadgePicture
          shape={badge.shape}
          colors={colors}
          picture={badgePictureAddress(badge.picture)}
        />
        <Rows.TokenText>
          <S.BadgeLink href={C.badgePath(badge.id)}>{badge.name}</S.BadgeLink>
          <Rows.Facts>
            <span>{C.goalText(badge)}</span>
            <span>{C.holdersText(badge.people)}</span>
          </Rows.Facts>
        </Rows.TokenText>
      </S.Beside>
      {badge.active ? null : <Lozenge tone="neutral">{C.OFF}</Lozenge>}
    </Rows.Row>
  );
}

function AddBadge(): JSX.Element {
  const router = useRouter();
  return (
    <Button startIcon={<PlusIcon />} onClick={() => router.push(C.NEW_PATH)}>
      {C.ADD}
    </Button>
  );
}

/** Settings > Badges: what people can get, for what, and how many have each. */
export function BadgesScreen({ entry, colors, view }: BadgesScreenProps): JSX.Element {
  if ('problem' in view) {
    return (
      <SettingsStack>
        <SettingsPageTop entry={entry} />
        <ProblemCard rows={C.ROWS} clearHref={entry.path} problem={view.problem} />
      </SettingsStack>
    );
  }
  const { items } = view;
  const isFull = items.length >= BADGE_LIMITS.badges;
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} fact={C.LEAD} actions={isFull ? null : <AddBadge />} />
      <S.ListCard>
        {items.length > 0 ? (
          <Rows.ShortRows aria-label={entry.label}>
            {items.map((badge) => (
              <BadgeRow key={badge.id} badge={badge} colors={colors} />
            ))}
          </Rows.ShortRows>
        ) : (
          <EmptyState icon={<AdminIcon name="award" />} {...C.EMPTY} />
        )}
      </S.ListCard>
      {isFull ? <S.Soft>{C.FULL}</S.Soft> : null}
    </SettingsStack>
  );
}
