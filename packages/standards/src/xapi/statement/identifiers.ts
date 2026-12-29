import { CONTEXT_ACTIVITY_KEYS } from './context.js';
import {
  type Actor,
  type Context,
  type ContextActivities,
  type Group,
  type InverseFunctionalIdentifier,
  type Statement,
  type StatementObject,
  type SubStatement,
} from './types.js';

function identifier({ mbox, mbox_sha1sum, openid, account }: Actor): InverseFunctionalIdentifier {
  if (mbox !== undefined) {
    return { mbox };
  }
  if (mbox_sha1sum !== undefined) {
    return { mbox_sha1sum };
  }
  if (openid !== undefined) {
    return { openid };
  }
  return account === undefined ? {} : { account };
}

function groupIds(group: Group): Group {
  const id = identifier(group);
  return Object.keys(id).length > 0
    ? { objectType: 'Group', ...id }
    : { objectType: 'Group', member: group.member?.map(identifier) };
}

const actorIds = (actor: Actor): Actor =>
  actor.objectType === 'Group' ? groupIds(actor) : identifier(actor);

function contextActivityIds(activities: ContextActivities): ContextActivities {
  const ids: ContextActivities = {};
  for (const key of CONTEXT_ACTIVITY_KEYS) {
    const entries = activities[key];
    if (entries !== undefined) {
      ids[key] = entries.map(({ id }) => ({ id }));
    }
  }
  return ids;
}

function contextIds(context: Context): Context {
  const { instructor, team, contextActivities } = context;
  return {
    ...context,
    ...(instructor === undefined ? {} : { instructor: actorIds(instructor) }),
    ...(team === undefined ? {} : { team: groupIds(team) }),
    ...(contextActivities === undefined
      ? {}
      : { contextActivities: contextActivityIds(contextActivities) }),
  };
}

function objectIds(object: SubStatement['object']): SubStatement['object'] {
  switch (object.objectType) {
    case 'Agent':
      return { objectType: 'Agent', ...identifier(object) };
    case 'Group':
      return groupIds(object);
    case 'StatementRef':
      return object;
    default:
      return { id: object.id };
  }
}

function coreIds({ actor, verb, context }: Pick<Statement, 'actor' | 'verb' | 'context'>) {
  return {
    actor: actorIds(actor),
    verb: { id: verb.id },
    ...(context === undefined ? {} : { context: contextIds(context) }),
  };
}

function targetIds(object: StatementObject): StatementObject {
  return object.objectType === 'SubStatement'
    ? { ...object, ...coreIds(object), object: objectIds(object.object) }
    : objectIds(object);
}

/** A validated 1.0.3 Statement in format=ids. Extension data and statement-level facts stay opaque. */
export function statementIdentifiers(statement: Statement): Statement {
  const { object, authority } = statement;
  return {
    ...statement,
    ...coreIds(statement),
    object: targetIds(object),
    ...(authority === undefined ? {} : { authority: actorIds(authority) }),
  };
}
