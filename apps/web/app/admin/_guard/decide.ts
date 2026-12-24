import type { AdminNeedsCode } from '@open-lms/contracts';
import type { Me, MeResult } from '../../_api/me';
import { canOpen, hasAdminAccess, sectionPathFor } from '../_menu/access';
import { ACCOUNT_PATH } from '../_menu/settings-entries';
import {
  ADMIN_MENU,
  ADMIN_SECTIONS,
  type AdminMenuEntry,
  type AdminMenuGroup,
  type AdminSectionKey,
} from '../_menu/menu';

export type AdminStateKind =
  | 'signed_out'
  | 'not_registered'
  | 'email_not_verified'
  | 'deactivated'
  | 'company_closed'
  | 'company_changed'
  | 'company_people_limit'
  | 'no_admin_access'
  | 'admin_needs_code'
  | 'school_admin_needs_code'
  | 'auth_unavailable'
  | 'unreachable'
  | 'error'
  | 'not_configured';

/** Why the admin area cannot be shown, in a form that is safe to draw. */
export interface AdminState {
  kind: AdminStateKind;
  /** For `error` and `not_configured`: the reference to search the server log for. */
  requestId: string | null;
  limit?: number;
}

export type ShellDecision = { kind: 'shell'; me: Me } | { kind: 'state'; state: AdminState };

export type PageDecision =
  | { kind: 'allow'; me: Me }
  | { kind: 'state'; state: AdminState }
  | { kind: 'page_refused'; me: Me };

export type SectionDecision =
  { kind: 'open'; me: Me } | { kind: 'go'; path: string } | { kind: 'state'; state: AdminState };

const state = (kind: AdminStateKind, requestId: string | null = null): ShellDecision => ({
  kind: 'state',
  state: { kind, requestId },
});

function refusal(result: Exclude<MeResult, { kind: 'ok' }>): ShellDecision {
  switch (result.kind) {
    case 'company_people_limit':
      return { kind: 'state', state: { ...result, requestId: null } };
    case 'forbidden':
    case 'invite_not_accepted':
      return state('no_admin_access');
    case 'unavailable':
      return state(result.reason === 'auth' ? 'auth_unavailable' : 'unreachable');
    case 'error':
      return state('error', result.requestId);
    case 'not_configured':
      return state('not_configured', result.reference);
    default:
      return state(result.kind);
  }
}

const NO_ACCESS: Readonly<Record<AdminNeedsCode | 'none', AdminStateKind>> = {
  none: 'no_admin_access',
  local: 'admin_needs_code',
  school: 'school_admin_needs_code',
};

/** Whether to draw the shell at all: only for a signed-in person with some admin access. */
export function decideShell(
  result: MeResult,
  menu: readonly AdminMenuGroup[] = ADMIN_MENU,
): ShellDecision {
  if (result.kind !== 'ok') {
    return refusal(result);
  }
  if (hasAdminAccess(result.me, menu)) {
    return { kind: 'shell', me: result.me };
  }
  return state(NO_ACCESS[result.me.adminNeedsCode ?? 'none']);
}

/** Whether to draw one page: the shell's rule, then the page's own permission. */
export function decidePage(
  result: MeResult,
  entry: AdminMenuEntry | null,
  menu: readonly AdminMenuGroup[] = ADMIN_MENU,
): PageDecision {
  const shell = decideShell(result, menu);
  if (shell.kind === 'state') {
    return shell;
  }
  const allowed = entry === null || canOpen(shell.me, entry, menu);
  return { kind: allowed ? 'allow' : 'page_refused', me: shell.me };
}

/**
 * What a section's own address does, after the shell's rule: it lists the section's pages, or
 * leads to the only one. A person who may open none is led to their own account.
 */
export function decideSection(
  result: MeResult,
  section: AdminSectionKey,
  menu: readonly AdminMenuGroup[] = ADMIN_MENU,
): SectionDecision {
  const shell = decideShell(result, menu);
  if (shell.kind === 'state') {
    return shell;
  }
  const path = sectionPathFor(shell.me, section, menu) ?? ACCOUNT_PATH;
  return path === ADMIN_SECTIONS[section].path
    ? { kind: 'open', me: shell.me }
    : { kind: 'go', path };
}
