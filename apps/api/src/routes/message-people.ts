import {
  ConversationParams,
  MessagePeople,
  MessagePeopleQuery,
  MessagePlaces,
  WritablePerson,
} from '@open-lms/contracts';
import { messagePeople, messagePerson, messagePlaces, type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { noSuchCourse } from './course-shapes.js';
import { courseRoles, noSuchPerson, requireMessages } from './message-access.js';

const access = 'signed-in';
const errors = ['not_found'] as const;

type UseDb = () => Database;

function registerPlaces(api: Api, db: UseDb): void {
  api.route({
    method: 'get',
    path: '/me/messages/places',
    access,
    response: MessagePlaces,
    errors,
    handler: async ({ principal }) => {
      await requireMessages(db(), principal);
      return messagePlaces(db(), principal, courseRoles(principal));
    },
  });

  api.route({
    method: 'get',
    path: '/me/messages/people',
    access,
    query: MessagePeopleQuery,
    response: MessagePeople,
    errors,
    handler: async ({ principal, query }) => {
      await requireMessages(db(), principal);
      const found = await messagePeople(db(), principal, courseRoles(principal), query);
      if (!found) {
        throw noSuchCourse();
      }
      return { items: found.people, more: found.more };
    },
  });
}

function registerPerson(api: Api, db: UseDb): void {
  api.route({
    method: 'get',
    path: '/me/messages/people/:id',
    access,
    params: ConversationParams,
    response: WritablePerson,
    errors,
    handler: async ({ principal, params }) => {
      await requireMessages(db(), principal);
      const person = await messagePerson(db(), principal, courseRoles(principal), params.id);
      if (!person) {
        throw noSuchPerson();
      }
      return person;
    },
  });
}

/** Somebody to write to is found in a course or a team. Nothing here looks in the whole company. */
export function registerMessagePeople(api: Api, db: UseDb): void {
  registerPlaces(api, db);
  registerPerson(api, db);
}
