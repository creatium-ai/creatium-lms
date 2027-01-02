import { z } from 'zod';
import {
  isReservedOwnFieldName,
  NewOwnFieldBody,
  OWN_FIELD_LIMITS,
  OWN_FIELD_MADE_OTHERWISE,
  OwnField,
  OwnFieldAbout,
  OwnFieldChangesBody,
  OwnFieldList,
  OwnFieldOrderBody,
  OwnFieldParams,
  OwnFieldSeen,
  OwnFieldUse,
  OwnFieldsQuery,
} from '@open-lms/contracts';
import {
  changeOwnField,
  createOwnField,
  deleteOwnField,
  listOwnFields,
  orderOwnFields,
  useOfField,
  type Database,
  type OwnFieldOutcome,
  type OwnFieldRefusal,
  type OwnFieldRefused,
  type OwnFieldRow,
  type OwnFieldRules,
  type OwnFieldsInOrder,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { anyOf, overUnits } from '../http/access.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';

const FIELDS = '/own-fields';
const FIELD = '/own-fields/:id';
const access = 'org.manage';
// Whoever reads people needs to know what the fields are that they are shown.
const MANAGE_PEOPLE = 'people.manage';
const READ = anyOf(access, MANAGE_PEOPLE, overUnits('people.read'));

const RULES: OwnFieldRules = {
  limit: OWN_FIELD_LIMITS.fields,
  isReserved: (about, name) => isReservedOwnFieldName(OwnFieldAbout.parse(about), name),
};

const OPTIONS = 'body.options';
const conflict = (message: string, path?: string) => (): ApiError =>
  new ApiError('conflict', message, path === undefined ? undefined : [{ path, message }]);
const invalid = (path: string, message: string) => (): ApiError =>
  new ApiError('validation_failed', 'Some of the input is not valid', [{ path, message }]);

/** The question before something with people in it goes: what a rule asked for is then asked no more. */
const OPENS = 'Lessons that are only for people with it then open for everyone.';

const REFUSALS: Record<OwnFieldRefusal, () => ApiError> = {
  not_found: () => new ApiError('not_found', 'There is no such field'),
  name_taken: conflict('A field with this name already exists', 'body.name'),
  name_reserved: invalid('body.name', 'The LMS already has this. Give the field another name'),
  deleted_meanwhile: conflict('This field was deleted meanwhile. Nothing was created', 'body.key'),
  made_otherwise: conflict(
    'This field was made already, but not like this. Nothing was changed',
    OWN_FIELD_MADE_OTHERWISE,
  ),
  too_many: conflict(`You can have up to ${OWN_FIELD_LIMITS.fields} fields of your own`, 'limit'),
  changed: conflict('Someone else changed the fields, so nothing was done'),
  not_a_list: invalid(OPTIONS, 'Only a list has choices'),
  no_such_option: conflict('One of these choices is no longer there', OPTIONS),
  option_taken: conflict('A choice is in the list twice', OPTIONS),
  in_use: conflict(`People have a value in this field, so it was not deleted. ${OPENS}`),
  option_in_use: conflict(`People have a choice that is left out, so nothing was saved. ${OPENS}`),
  busy: conflict('Someone else is changing the fields right now. Try again.'),
};
const people = (count: number): string => `${count} ${count === 1 ? 'person has' : 'people have'}`;

function refusalOf({ refused, lost }: OwnFieldRefused): ApiError {
  const error = REFUSALS[refused]();
  if (!lost) {
    return error;
  }
  // How many people it is about, so a page can ask, and what to send back when the answer is yes.
  const said = lost.inUse.map((one) => ({
    path: 'people',
    message: `${people(one.people)} "${one.name}"`,
  }));
  const hash = lost.peopleHash ? [{ path: 'seenPeopleHash', message: lost.peopleHash }] : [];
  return new ApiError(error.code, error.message, [...said, ...hash]);
}

const toField = ({ about, ...field }: OwnFieldRow): OwnField => ({
  ...field,
  about: OwnFieldAbout.parse(about),
});

const toList = ({ fields, order }: OwnFieldsInOrder): OwnFieldList => ({
  items: fields.map(toField),
  order,
});

function fieldOr(outcome: OwnFieldOutcome): OwnField {
  if (!outcome.ok) {
    throw refusalOf(outcome);
  }
  return toField(outcome.field);
}

function registerChanging(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: FIELDS,
    access,
    body: NewOwnFieldBody,
    response: OwnField,
    status: 201,
    handler: async ({ principal, requestId, body }) =>
      fieldOr(await createOwnField(db(), actorOf(principal, requestId), body, RULES)),
  });

  api.route({
    method: 'patch',
    path: FIELD,
    access,
    params: OwnFieldParams,
    body: OwnFieldChangesBody,
    response: OwnField,
    handler: async ({ principal, requestId, params, body }) =>
      fieldOr(await changeOwnField(db(), actorOf(principal, requestId), params.id, body, RULES)),
  });

  api.route({
    method: 'delete',
    path: FIELD,
    access,
    params: OwnFieldParams,
    query: OwnFieldSeen,
    response: z.null(),
    status: 204,
    handler: async ({ principal, requestId, params, query }) => {
      const actor = actorOf(principal, requestId);
      const { revision, seenPeopleHash: peopleHash } = query;
      const outcome = await deleteOwnField(db(), actor, params.id, { revision, peopleHash });
      if (!outcome.ok) {
        throw refusalOf(outcome);
      }
      return null;
    },
  });
}

function registerReading(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: FIELDS,
    access: READ,
    query: OwnFieldsQuery,
    response: OwnFieldList,
    handler: async ({ principal, query }) => {
      const all = toList(await listOwnFields(db(), principal.organisationId, query.about));
      const { permissions } = principal;
      if (permissions.includes(access) || permissions.includes(MANAGE_PEOPLE)) {
        return all;
      }
      // One that is hidden from the caller is left out, and so is what stands for all of them: it
      // would be another one when a hidden field comes or goes.
      return { items: all.items.filter((field) => field.managersSee) };
    },
  });

  /** For the question before a deletion: how many people would lose something. */
  api.route({
    method: 'get',
    path: '/own-fields/:id/use',
    access,
    params: OwnFieldParams,
    response: OwnFieldUse,
    handler: async ({ principal, params }) => {
      const use = await useOfField(db(), principal.organisationId, params.id);
      if (!use) {
        throw refusalOf({ ok: false, refused: 'not_found' });
      }
      return use;
    },
  });
}

/** What a company wants to know about people besides what the LMS keeps itself. */
export function registerOwnFieldRoutes(api: Api, db: () => Database): void {
  registerReading(api, db);
  registerChanging(api, db);

  api.route({
    method: 'put',
    path: '/own-fields/order',
    access,
    body: OwnFieldOrderBody,
    response: OwnFieldList,
    handler: async ({ principal, requestId, body: { about, seenOrder, ids } }) => {
      const actor = actorOf(principal, requestId);
      const outcome = await orderOwnFields(db(), actor, about, { seen: seenOrder, ids });
      if (!outcome.ok) {
        throw refusalOf(outcome);
      }
      return toList(outcome);
    },
  });
}
