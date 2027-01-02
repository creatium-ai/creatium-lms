// @vitest-environment node
import { PERMISSIONS, ROLE_PERMISSIONS, ROLES, type Role } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { canOpen, hasAdminAccess, menuFor, sectionPathFor, type Access } from '../access';
import { ADMIN_MENU, entriesOf, entryByKey, type AdminMenuGroup } from '../menu';

const person = (...roles: Role[]): Access => ({
  roles: ROLES.filter((role) => roles.includes(role)),
  permissions: PERMISSIONS.filter((permission) =>
    roles.some((role) => ROLE_PERMISSIONS[role].includes(permission)),
  ),
});

const LEARNER: Access = { roles: [], permissions: [] };
const keys = (menu: AdminMenuGroup[]): string[] => entriesOf(menu).map((entry) => entry.key);
const ALL = [
  'overview',
  'courses',
  'library',
  'calendar',
  'people',
  'organisation',
  'analytics',
  'roles',
  'brand',
  'account',
  'connect',
  'general',
  'people-fields',
  'policies',
  'badges',
  'email',
  'course-files',
  'jobs',
  'notifications',
  'messages',
  'community',
  'audit',
  'sign-in',
  'ai',
  'ai-coach',
  'creatium',
  'connectors',
  'mcp',
  'meetings',
  'outside-tools',
  'webhooks',
];

describe('the menu each role sees', () => {
  it.each(['it_admin', 'admin'] as const)('shows a person who is %s every section', (role) => {
    expect(keys(menuFor(person(role)))).toEqual(ALL);
  });

  it('shows an author home, courses, the library, the calendar and their own pages', () => {
    expect(keys(menuFor(person('author')))).toEqual([
      'overview',
      'courses',
      'library',
      'calendar',
      'account',
      'connect',
    ]);
  });

  it('shows a manager home, people, the organisation tree, analytics and their own pages', () => {
    expect(keys(menuFor(person('manager')))).toEqual([
      'overview',
      'people',
      'organisation',
      'analytics',
      'account',
      'connect',
    ]);
  });

  it('shows an auditor what a manager sees, and the audit log', () => {
    expect(keys(menuFor(person('auditor')))).toEqual([
      'overview',
      'people',
      'organisation',
      'analytics',
      'account',
      'connect',
      'audit',
    ]);
  });

  it('shows a person with two roles what either one opens', () => {
    expect(keys(menuFor(person('author', 'manager')))).toEqual([
      'overview',
      'courses',
      'library',
      'calendar',
      'people',
      'organisation',
      'analytics',
      'account',
      'connect',
    ]);
  });

  it('shows a person with no role nothing at all', () => {
    expect(menuFor(LEARNER)).toEqual([]);
  });

  it('leaves out a group that has no entry left', () => {
    const groups = menuFor(person('manager')).map((group) => group.key);
    expect(groups).toEqual(['administration']);
  });

  it('goes by permissions, not by role names', () => {
    const renamed: Access = { roles: ['it_admin'], permissions: ['audit.read'] };
    expect(keys(menuFor(renamed))).toEqual(['overview', 'account', 'connect', 'audit']);
  });
});

describe('admin access', () => {
  it.each(ROLES)('is held by %s', (role) => {
    expect(hasAdminAccess(person(role))).toBe(true);
  });

  it('is not held by a person with no role', () => {
    expect(hasAdminAccess(LEARNER)).toBe(false);
  });

  it('is not held on a permission that opens no section', () => {
    expect(hasAdminAccess({ roles: [], permissions: ['enrolments.manage'] })).toBe(false);
  });
});

describe('opening a page', () => {
  it('asks for the platform permission to choose the AI provider, not the one on what AI may read', () => {
    const holding = (permission: 'context.manage' | 'platform.manage'): Access => ({
      roles: [],
      permissions: [permission],
    });
    expect(canOpen(holding('platform.manage'), entryByKey('ai'))).toBe(true);
    expect(canOpen(holding('context.manage'), entryByKey('ai'))).toBe(false);
  });

  it('is refused without the page permission', () => {
    expect(canOpen(person('manager'), entryByKey('roles'))).toBe(false);
  });

  it('is allowed with the page permission', () => {
    expect(canOpen(person('manager'), entryByKey('people'))).toBe(true);
  });

  it('refuses the overview to a person with no admin access', () => {
    expect(canOpen(LEARNER, entryByKey('overview'))).toBe(false);
  });

  it('allows the overview to anyone with some admin access', () => {
    expect(canOpen(person('author'), entryByKey('overview'))).toBe(true);
  });
});

describe('entries added by other modules', () => {
  const withModule: AdminMenuGroup[] = [
    ...ADMIN_MENU.filter((group) => group.key !== 'modules'),
    {
      key: 'modules',
      label: 'More',
      entries: [
        {
          key: 'branding',
          label: 'Branding',
          path: '/admin/branding',
          icon: 'palette',
          permission: 'platform.manage',
          summary: 'Logo and colours.',
        },
      ],
    },
  ];

  it('show for a person with the entry permission', () => {
    expect(keys(menuFor(person('it_admin'), withModule))).toContain('branding');
  });

  it('stay hidden without it', () => {
    expect(keys(menuFor(person('author'), withModule))).not.toContain('branding');
  });

  it('can be found by key', () => {
    expect(entryByKey('branding', withModule).path).toBe('/admin/branding');
  });
});

describe('a manager over one unit only', () => {
  const unitManager: Access = {
    roles: [],
    permissions: [],
    unitRoles: [{ permissions: ['people.read', 'progress.read'] }],
  };

  it('has admin access, through their teams', () => {
    expect(hasAdminAccess(unitManager)).toBe(true);
  });

  it('sees the overview, their people, the organisation tree and analytics, and their own pages', () => {
    expect(keys(menuFor(unitManager))).toEqual([
      'overview',
      'people',
      'organisation',
      'analytics',
      'account',
      'connect',
    ]);
  });

  it('can open the people list, which the API limits to their teams', () => {
    expect(canOpen(unitManager, entryByKey('people'))).toBe(true);
  });

  it('can open analytics, where the API gives the figures of their teams', () => {
    expect(canOpen(unitManager, entryByKey('analytics'))).toBe(true);
  });

  it('gets no people from a unit role that does not let them see people', () => {
    const progressOnly: Access = {
      ...unitManager,
      unitRoles: [{ permissions: ['progress.read'] }],
    };
    expect(canOpen(progressOnly, entryByKey('people'))).toBe(false);
  });

  it('gets nothing from a unit role on an entry that does not ask for one', () => {
    const roles = { ...entryByKey('roles'), permission: 'people.read' as const };
    expect(canOpen(unitManager, roles)).toBe(false);
  });
});

describe('where the Settings address leads', () => {
  const only = (...permissions: Access['permissions'][number][]): Access => ({
    roles: [],
    permissions,
  });

  // Who types the address, and where it leads. Null: nothing there is theirs to open.
  it.each<[string, Access, string | null]>([
    ['an IT admin', person('it_admin'), '/admin/settings'],
    ['an auditor', person('auditor'), '/admin/settings/audit-log'],
    ['a manager', person('manager'), null],
    ['a creator', person('author'), null],
    ['a learner', LEARNER, null],
    ['someone who may only read the audit log', only('audit.read'), '/admin/settings/audit-log'],
  ])('%s', (_who, access, path) => {
    expect(sectionPathFor(access, 'settings')).toBe(path);
  });

  it('has nothing for someone with a role over one unit only', () => {
    const overUnit: Access = { ...LEARNER, unitRoles: [{ permissions: ['people.read'] }] };
    expect(sectionPathFor(overUnit, 'settings')).toBeNull();
  });
});
