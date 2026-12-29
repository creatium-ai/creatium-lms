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
  OwnFieldsQuery,
} from '@open-lms/contracts';
import {
  changeOwnField,
  createOwnField,
  deleteOwnField,
  listOwnFields,
  orderOwnFields,
  type Database,
  type OwnFieldOutcome,
  type OwnFieldRefusal,
  type OwnFieldRow,
  type OwnFieldRules,
  type OwnFieldsInOrder,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';

const FIELDS = '/own-fields';
const FIELD = '/own-fields/:id';
const access = 'org.manage';

const RULES: OwnFieldRules = {
  limit: OWN_FIELD_LIMITS.fields,
  isReserved: (about, name) => isReservedOwnFieldName(OwnFieldAbout.parse(about), name),
};

const OPTIONS = 'body.options';
const conflict = (message: string, path?: string) => (): ApiError =>
  new ApiError('conflict', message, path === undefined ? undefined : [{ path, message }]);
const invalid = (path: string, message: string) => (): ApiError =>
  new ApiError('validation_failed', 'Some of the input is not valid', [{ path, message }]);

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
  busy: conflict('Someone else is changing the fields right now. Try again.'),
};
const refusalOf = (reason: OwnFieldRefusal): ApiError => REFUSALS[reason]();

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
    throw refusalOf(outcome.refused);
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
      const outcome = await deleteOwnField(db(), actor, params.id, query.revision);
      if (outcome !== 'deleted') {
        throw refusalOf(outcome);
      }
      return null;
    },
  });
}

/** What a company wants to know about people besides what the LMS keeps itself. */
export function registerOwnFieldRoutes(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: FIELDS,
    access,
    query: OwnFieldsQuery,
    response: OwnFieldList,
    handler: async ({ principal, query }) =>
      toList(await listOwnFields(db(), principal.organisationId, query.about)),
  });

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
        throw refusalOf(outcome.refused);
      }
      return toList(outcome);
    },
  });
}
