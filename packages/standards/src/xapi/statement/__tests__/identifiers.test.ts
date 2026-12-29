import { describe, expect, it } from 'vitest';
import { statementIdentifiers } from '../identifiers.js';
import { type Activity, type Agent, type Group, type Statement } from '../types.js';

const verb = { id: 'https://example.test/verbs/read', display: { en: 'Read' } };
const activity: Activity = {
  id: 'https://example.test/activities/page',
  objectType: 'Activity',
  definition: { name: { en: 'Page' } },
};
const agent: Agent = {
  objectType: 'Agent',
  account: { homePage: 'https://example.test', name: 'fixture-learner' },
  name: 'Learning participant',
};
const identified: Group = {
  objectType: 'Group',
  name: 'Review group',
  mbox: 'mailto:review@example.test',
  member: [agent],
};
const anonymous: Group = {
  objectType: 'Group',
  name: 'Anonymous review group',
  member: [
    agent,
    { name: 'Second learner', openid: 'https://example.test/learners/2' },
    { name: 'Third learner', mbox: 'mailto:third@example.test' },
    { name: 'Fourth learner', mbox_sha1sum: 'b'.repeat(40) },
  ],
};

describe('statement identifiers', () => {
  it('projects only xAPI objects and leaves extension content and the stored statement alone', () => {
    const extensions = { 'https://example.test/payload': { actor: agent, activity, verb } };
    const body: Statement = {
      id: '220b0b46-30b0-4fd5-bd05-3b85167b1e22',
      actor: agent,
      verb,
      object: activity,
      authority: identified,
      context: {
        instructor: identified,
        team: anonymous,
        contextActivities: {
          parent: [activity],
          grouping: [activity],
          category: [activity],
          other: [activity],
        },
        extensions,
      },
      result: { completion: true, extensions },
      stored: '2026-12-28T08:00:00Z',
    };
    const original = structuredClone(body);
    const activityId = { id: activity.id };
    const identifiedId = { objectType: 'Group', mbox: identified.mbox };
    expect(statementIdentifiers(body)).toEqual({
      ...body,
      actor: { account: agent.account },
      verb: { id: verb.id },
      object: activityId,
      authority: identifiedId,
      context: {
        extensions,
        instructor: identifiedId,
        team: {
          objectType: 'Group',
          member: [
            { account: agent.account },
            { openid: 'https://example.test/learners/2' },
            { mbox: 'mailto:third@example.test' },
            { mbox_sha1sum: 'b'.repeat(40) },
          ],
        },
        contextActivities: {
          parent: [activityId],
          grouping: [activityId],
          category: [activityId],
          other: [activityId],
        },
      },
    });
    expect(body).toEqual(original);
  });

  it('preserves required object discriminators and projects a SubStatement', () => {
    const statement: Statement = {
      actor: agent,
      verb,
      object: {
        objectType: 'SubStatement',
        actor: identified,
        verb,
        object: { ...agent, objectType: 'Agent' },
        context: { instructor: agent },
      },
    };
    expect(statementIdentifiers(statement).object).toEqual({
      objectType: 'SubStatement',
      actor: { objectType: 'Group', mbox: identified.mbox },
      verb: { id: verb.id },
      object: { objectType: 'Agent', account: agent.account },
      context: { instructor: { account: agent.account } },
    });
    const ref = { objectType: 'StatementRef', id: '220b0b46-30b0-4fd5-bd05-3b85167b1e22' } as const;
    expect(statementIdentifiers({ ...statement, object: ref }).object).toEqual(ref);
  });
});
