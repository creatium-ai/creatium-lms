'use client';

import { Button, IconButton, Menu, MoreIcon } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { PhoneAction, WideAction } from '../../people/_list/styles';
import { ASSIGN_FROM_FILE } from '../_copy/assign-file';
import { NEW_COURSE } from '../_copy/courses';
import { ADD_PATH, ASSIGN_PATH } from './list-state';

const MORE = 'More for courses';

/** The way to assign many courses, for a person who may. A phone has it in a menu. */
export function HeadActions({ mayAssign }: { mayAssign: boolean }): JSX.Element {
  const router = useRouter();
  const openAssign = (): void => router.push(ASSIGN_PATH);
  return (
    <>
      {mayAssign ? (
        <WideAction>
          <Button variant="secondary" onClick={openAssign}>
            {ASSIGN_FROM_FILE}
          </Button>
        </WideAction>
      ) : null}
      <Button onClick={() => router.push(ADD_PATH)}>{NEW_COURSE}</Button>
      {mayAssign ? (
        <PhoneAction>
          <Menu
            label={MORE}
            items={[{ id: 'assign', label: ASSIGN_FROM_FILE, onSelect: openAssign }]}
            renderTrigger={(trigger) => (
              <IconButton {...trigger} size="lg" aria-label={MORE}>
                <MoreIcon size={18} strokeWidth={2.6} />
              </IconButton>
            )}
          />
        </PhoneAction>
      ) : null}
    </>
  );
}
