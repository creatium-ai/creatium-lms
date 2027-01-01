import { describe, expect, it } from 'vitest';
import { aTool } from '../../../../../../../test/outside-tools';
import { checkTool, fieldsOf, valuesOf, type ToolValues } from '../form';

const TYPED: ToolValues = {
  deepLinkUrl: '',
  name: ' Practice coach ',
  loginUrl: ' https://tool.example.org/login ',
  targetLinkUri: 'https://tool.example.org/launch',
  redirectUris: '',
  keyKind: 'jwks_url',
  keyUrl: 'https://tool.example.org/jwks',
  keyText: '',
  custom: '',
  allowedFields: [],
  roster: 'off',
};
const bodyOf = (values: ToolValues, tool = null as Parameters<typeof checkTool>[1]) => {
  const checked = checkTool(values, tool);
  return checked.ok ? checked.body : checked.fields;
};

describe('a new tool', () => {
  it('starts with nothing the tool may know', () => {
    expect(valuesOf(null).allowedFields).toEqual([]);
  });

  it('is sent as it was typed, with the launch address as its only redirect', () => {
    expect(bodyOf(TYPED)).toEqual({
      name: 'Practice coach',
      loginUrl: 'https://tool.example.org/login',
      targetLinkUri: TYPED.targetLinkUri,
      redirectUris: [TYPED.targetLinkUri],
      key: { kind: 'jwks_url', url: TYPED.keyUrl },
      custom: {},
      allowedFields: [],
    });
  });

  it('takes one redirect from each line, once', () => {
    const redirectUris =
      'https://a.example.org/x\n\n https://b.example.org/y \nhttps://a.example.org/x';
    expect(bodyOf({ ...TYPED, redirectUris })).toMatchObject({
      redirectUris: ['https://a.example.org/x', 'https://b.example.org/y'],
    });
  });

  it('sends only the kind of key that was chosen', () => {
    const pasted = { ...TYPED, keyKind: 'public_key', keyText: ' a key ' } as const;
    expect(bodyOf(pasted)).toMatchObject({ key: { kind: 'public_key', key: 'a key' } });
  });

  it('sends the custom parameters that were typed', () => {
    const custom = 'level=beginner\ncourseId=';
    expect(bodyOf({ ...TYPED, custom })).toMatchObject({
      custom: { level: 'beginner', courseId: '' },
    });
  });

  it('names custom parameters that are wrong together with the other fields', () => {
    expect(bodyOf({ ...TYPED, custom: 'level' })).toEqual(['custom']);
    expect(bodyOf({ ...TYPED, name: '', custom: 'level' })).toEqual(['name', 'custom']);
  });

  it('names every field that is wrong, and not the redirect that was left empty', () => {
    expect(bodyOf(valuesOf(null))).toEqual(['name', 'loginUrl', 'targetLinkUri', 'keyUrl']);
    expect(bodyOf({ ...TYPED, keyKind: 'public_key' })).toEqual(['keyText']);
    expect(bodyOf({ ...TYPED, redirectUris: 'tool.example.org' })).toEqual(['redirectUris']);
  });
});

describe('a tool that is there', () => {
  it('is shown as it is saved', () => {
    const tool = aTool({ redirectUris: ['https://a.example.org/x', 'https://b.example.org/y'] });
    expect(valuesOf(tool)).toMatchObject({
      name: 'Practice coach',
      redirectUris: 'https://a.example.org/x\nhttps://b.example.org/y',
      keyKind: 'jwks_url',
    });
  });

  it.each<[Partial<ToolValues>, object]>([
    [{ name: ' Sales coach ' }, { name: 'Sales coach' }],
    [
      { loginUrl: 'https://b.example.org/in' },
      { loginUrl: 'https://b.example.org/in', was: { loginUrl: 'https://tool.example.org/login' } },
    ],
    [
      { targetLinkUri: 'https://b.example.org/x' },
      {
        targetLinkUri: 'https://b.example.org/x',
        was: { targetLinkUri: 'https://tool.example.org/launch' },
      },
    ],
    [
      { redirectUris: 'https://b.example.org/y' },
      {
        redirectUris: ['https://b.example.org/y'],
        was: { redirectUris: ['https://tool.example.org/launch'] },
      },
    ],
    [
      { keyUrl: 'https://b.example.org/jwks' },
      { key: { kind: 'jwks_url', url: 'https://b.example.org/jwks' } },
    ],
    [{ custom: 'level=two' }, { custom: { level: 'two' }, was: { custom: {} } }],
    [{ allowedFields: ['name', 'roles'] }, { allowedFields: ['name', 'roles'] }],
  ])('sends only what was changed: %j', (typed, sent) => {
    const tool = aTool({ allowedFields: ['name'] });
    expect(bodyOf({ ...valuesOf(tool), ...typed }, tool)).toEqual(sent);
  });

  it('sends the old values too when a save without an answer may have changed them', () => {
    const tool = aTool({ keyUrl: null });
    const opened = valuesOf(tool);
    const tried = { ...opened, name: 'Sales coach', custom: 'level=one', keyText: 'new' };
    const checked = checkTool(opened, tool, [tried]);
    const body = { name: 'Practice coach', custom: {}, was: { custom: {} } };
    expect(checked).toEqual({ ok: true, body });
    expect(checkTool({ ...opened, name: 'Sales coach' }, tool, [tried])).toMatchObject({
      body: { name: 'Sales coach' },
    });
  });

  it('sends the choice about who is in a course, and what it was', () => {
    const tool = aTool({ roster: 'names' });
    const was = { roster: 'names' };
    expect(bodyOf({ ...valuesOf(tool), roster: 'off' }, tool)).toEqual({ roster: 'off', was });
    expect(bodyOf({ ...TYPED, roster: 'emails' })).toMatchObject({ roster: 'emails' });
    // An API from before this choice refuses a field it does not know.
    expect(JSON.stringify(bodyOf(TYPED))).not.toContain('roster');
  });

  it('has nothing to send when all is as it was, in whatever order it was ticked', () => {
    const tool = aTool({ allowedFields: ['name', 'roles'] });
    expect(bodyOf(valuesOf(tool), tool)).toEqual({});
    const ticked = { ...valuesOf(tool), allowedFields: ['roles', 'name'] as const };
    expect(bodyOf(ticked, tool)).toEqual({});
  });

  it('keeps its pasted key unless a new one is pasted', () => {
    const tool = aTool({ keyUrl: null });
    const values = valuesOf(tool);
    expect(values).toMatchObject({ keyKind: 'public_key', keyText: '' });
    expect(bodyOf(values, tool)).not.toHaveProperty('key');
    expect(bodyOf({ ...values, keyText: 'new' }, tool)).toMatchObject({ key: { key: 'new' } });
  });

  it('needs a key when it goes from an address to a pasted one', () => {
    const tool = aTool();
    expect(bodyOf({ ...valuesOf(tool), keyKind: 'public_key' }, tool)).toEqual(['keyText']);
  });

  it('shows its custom parameters, and sends them only when they were changed', () => {
    const tool = aTool({ custom: { level: 'one', unit: '3' } });
    const values = valuesOf(tool);
    expect(values.custom).toBe('level=one\nunit=3');
    expect(bodyOf(values, tool)).not.toHaveProperty('custom');
    expect(bodyOf({ ...values, custom: 'level=two' }, tool)).toMatchObject({
      custom: { level: 'two' },
    });
    expect(bodyOf({ ...values, custom: '' }, tool)).toMatchObject({ custom: {} });
  });

  it.each(['note=mine', 'unfinished'])(
    'omits a leftover custom draft when stored parameters are hidden: %s',
    (custom) => {
      const tool = aTool({ custom: { note: 'one\ntwo' } });
      const typed = { ...valuesOf(tool), name: 'New tool name', custom };
      expect(bodyOf(typed, tool)).toEqual({ name: 'New tool name' });
    },
  );

  it('leaves custom parameters alone that the form cannot show', () => {
    const tool = aTool({ custom: { note: 'one\ntwo' } });
    expect(valuesOf(tool).custom).toBe('');
    expect(bodyOf(valuesOf(tool), tool)).not.toHaveProperty('custom');
  });
});

it('reads the fields from the paths the API names', () => {
  expect(fieldsOf(['body.key.url', 'redirectUris', 'body.loginUrl', 'other'])).toEqual([
    'loginUrl',
    'redirectUris',
    'keyUrl',
  ]);
  expect(fieldsOf(['key.key'])).toEqual(['keyText']);
});

it('opts in to picking content and can turn it off again', () => {
  const deepLinkUrl = 'https://tool.example.org/list';
  expect(bodyOf({ ...TYPED, deepLinkUrl })).toMatchObject({ deepLinkUrl });
  const empty = aTool();
  expect(bodyOf({ ...valuesOf(empty), deepLinkUrl }, empty)).toEqual({
    deepLinkUrl,
    was: { deepLinkUrl: null },
  });
  const tool = { ...empty, deepLinkUrl };
  expect(bodyOf({ ...valuesOf(tool), deepLinkUrl: '' }, tool)).toEqual({
    deepLinkUrl: null,
    was: { deepLinkUrl },
  });
  expect(bodyOf({ ...valuesOf(tool), deepLinkUrl: '', custom: 'level=two' }, tool)).toEqual({
    deepLinkUrl: null,
    custom: { level: 'two' },
    was: { custom: {}, deepLinkUrl },
  });
});
