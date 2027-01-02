import 'server-only';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { loadBrand } from '../../_api/brand';
import { loadMe, type Me } from '../../_api/me';
import { SIGN_IN_PATH, SIGN_OUT_PATH } from '../../_auth/session';
import { pageTexts } from '../../_language/page-language';
import { openPolicy } from '../../_policies/open-policy';
import { StalePolicy } from '../../_policies/PolicyScreen';
import { ADMIN_SECTIONS, entryByKey, type AdminSectionKey } from '../_menu/menu';
import { adminTabTitle } from '../_ui/brand';
import { PageNotFound, PageRefused } from '../_ui/pages';
import type { ShellEntry } from '../_ui/shell-model';
import { MESSAGE_WORDS, STATE_WORDS } from '../_ui/words';
import { StaleShellState } from '../_ui/StaleShellState';
import { decidePage, decideSection, type AdminState } from './decide';
import { nameOf } from './shell-data';

export interface AdminPageContext {
  me: Me;
  /** The person's display name, else their email. */
  name: string;
  /** This page's menu entry. What the menu shows comes from the shell: `useShellMenu`. */
  entry: ShellEntry;
}

function refused(state: AdminState): ReactNode {
  return <StaleShellState state={state} signInPath={SIGN_IN_PATH} signOutPath={SIGN_OUT_PATH} />;
}

/** What the person has to accept first, in place of the page. Null: nothing. */
async function policyFirst(me: Me): Promise<ReactNode> {
  const policy = await openPolicy(me);
  return policy && <StalePolicy policy={policy} />;
}

function contextFor(me: Me, key: string): AdminPageContext {
  const { label, path, icon, summary } = entryByKey(key);
  return { me, name: nameOf(me), entry: { key, label, path, icon, summary } };
}

/**
 * Declares an admin page. Every page under `app/admin/(shell)` is exported through this, so
 * none can render before `/me` says the person is signed in and holds the page's permission.
 * The layout checks too, but Next.js does not run a layout again when moving between pages.
 */
export function adminPage<Props = unknown>(
  key: string,
  render: (context: AdminPageContext, props: Props | undefined) => ReactNode,
  refusedLabel?: string,
) {
  const entry = entryByKey(key);
  // Next.js passes a page its `params` and `searchParams`; they go on to the page untouched.
  return async function AdminPage(props?: Props): Promise<ReactNode> {
    const decision = decidePage(await loadMe(), entry);
    if (decision.kind === 'state') {
      return refused(decision.state);
    }
    const policy = await policyFirst(decision.me);
    if (policy !== null) {
      return policy;
    }
    if (decision.kind === 'page_refused') {
      return <PageRefused label={refusedLabel ?? entry.label} />;
    }
    return render(contextFor(decision.me, key), props);
  };
}

/**
 * The page for an address nothing lives at: the same check first, then "not found". It draws
 * the page itself: thrown from under the shell's loading state, `notFound()` would leave the
 * HTML with only the loading placeholder.
 */
export function adminNotFoundPage() {
  return async function AdminNotFoundPage(): Promise<ReactNode> {
    const decision = decidePage(await loadMe(), null);
    if (decision.kind === 'state') {
      return refused(decision.state);
    }
    return (await policyFirst(decision.me)) ?? <PageNotFound />;
  };
}

/**
 * The page at a section's own address, such as `/admin/settings`: the list of its pages. A person
 * with one page to open, or none, is sent on instead.
 */
export function adminSectionPage<Props = unknown>(
  key: AdminSectionKey,
  render: (me: Me, props: Props | undefined) => ReactNode,
) {
  return async function AdminSectionPage(props?: Props): Promise<ReactNode> {
    const decision = decideSection(await loadMe(), key);
    if (decision.kind === 'state') {
      return refused(decision.state);
    }
    if (decision.kind !== 'open') {
      return redirect(decision.path);
    }
    return (await policyFirst(decision.me)) ?? render(decision.me, props);
  };
}

const REFUSED_TITLE = 'No access';
// Written out in full: a title template in the shell layout would skip the page beside it.
const titled = (name: string, company: string | null = null): { title: string } => ({
  title: adminTabTitle(name, company),
});
/** For a person in the admin area: with the name of their company. */
const titledForCompany = async (name: string) => titled(name, (await loadBrand()).name);

/** A page below a menu entry can have its own name and an extra rule for opening it. */
export interface PageTitle<Props = unknown> {
  name: string | ((props?: Props) => Promise<string | undefined>);
  /** What the page itself asks for, on top of the entry's permission. */
  mayOpen?: (me: Me) => boolean | Promise<boolean>;
}

/**
 * The browser-tab title of a page, as its `generateMetadata`. It goes through the same check,
 * so the name of a page is only shown to a person who may open it. Pass null for the page of
 * an address nothing lives at.
 */
export function adminTitle<Props = unknown>(key: string | null, page?: PageTitle<Props>) {
  const entry = key === null ? null : entryByKey(key);
  const { name, mayOpen } = page ?? {};
  return async function generateMetadata(props?: Props): Promise<{ title: string }> {
    const decision = decidePage(await loadMe(), entry);
    if (decision.kind === 'state') {
      return titled((await pageTexts(STATE_WORDS))[decision.state.kind].title);
    }
    if (decision.kind === 'page_refused' || (await mayOpen?.(decision.me)) === false) {
      return titledForCompany(REFUSED_TITLE);
    }
    const title = typeof name === 'function' ? await name(props) : name;
    return titledForCompany(title ?? entry?.label ?? (await pageTexts(MESSAGE_WORDS)).noPage);
  };
}

/** The same for a section's own address. */
export function adminSectionTitle(key: AdminSectionKey) {
  return async function generateMetadata(): Promise<{ title: string }> {
    const decision = decideSection(await loadMe(), key);
    const { label } = ADMIN_SECTIONS[key];
    return decision.kind === 'state'
      ? titled((await pageTexts(STATE_WORDS))[decision.state.kind].title)
      : titledForCompany(label);
  };
}
