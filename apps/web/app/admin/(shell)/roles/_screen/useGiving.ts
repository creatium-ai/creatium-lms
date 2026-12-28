import { NO_ROLE, type Role } from '@open-lms/contracts';
import { useId, useState } from 'react';
import { isGiven } from '../../people/_copy/roles';
import type { Viewer } from '../../people/_person/rules';
import { giveBlocked, type HolderBlock } from '../_rules/holders';
import type { RoleChoice } from '../_state/address';

export interface Giving {
  /** The role this viewer can give here; null when there is nothing to give, or they may not. */
  role: Role | null;
  /** Why this viewer cannot give a role that others can. */
  block: HolderBlock | null;
  /** Whether the search for a person is open. */
  open: boolean;
  setOpen: (open: boolean) => void;
  /** The id of the search, for the button that opens it. */
  id: string;
}

export function useGiving(role: RoleChoice, viewer: Viewer): Giving {
  const [open, setOpen] = useState(false);
  const id = useId();
  const given = role !== NO_ROLE && isGiven(role) ? role : null;
  const block = given && giveBlocked(viewer, given);
  return { role: block === null ? given : null, block, open, setOpen, id };
}
