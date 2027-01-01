import { describe, expect, it } from 'vitest';
import { Group, GroupChangesBody, NewGroupBody } from '../groups.js';

describe('a directory link on an LMS group', () => {
  const longest = '/' + 'a'.repeat(511);

  it('keeps the exact path and the path the admin saw, including a space at the end', () => {
    const change = { directoryPath: '/Staff/North ', was: { directoryPath: longest } };
    expect(GroupChangesBody.parse(change)).toEqual(change);
    expect(Group.shape.directoryPath.parse(change.directoryPath)).toBe(change.directoryPath);
  });

  it('uses null for a new link or a removal and accepts an older response without it', () => {
    const link = { directoryPath: longest, was: { directoryPath: null } };
    const unlink = { directoryPath: null, was: { directoryPath: longest } };
    expect(GroupChangesBody.parse(link)).toEqual(link);
    expect(GroupChangesBody.parse(unlink)).toEqual(unlink);
    expect(Group.shape.directoryPath.parse(null)).toBeNull();
    expect(Group.shape.directoryPath.parse(undefined)).toBeUndefined();
  });

  it.each(['', 'Sales', '/North//Sales', 'saml:realm:Sales', '/Bad\u0000', longest + 'a'])(
    'refuses %j as a new or previous path',
    (path) => {
      const change = (directoryPath: string | null, seen: string | null) =>
        GroupChangesBody.safeParse({ directoryPath, was: { directoryPath: seen } });
      expect(change(path, null).success).toBe(false);
      expect(change(null, path).success).toBe(false);
    },
  );

  it('requires the previous path for edits and refuses a link during group creation', () => {
    expect(GroupChangesBody.safeParse({ directoryPath: null }).success).toBe(false);
    expect(GroupChangesBody.safeParse({ directoryPath: longest, was: {} }).success).toBe(false);
    expect(NewGroupBody.safeParse({ name: 'Sales', directoryPath: longest }).success).toBe(false);
  });
});
