import * as schema from '../schema.js';
import { type LeftTable } from './types.js';

const SEALED = "locked with this server's key, which the new server does not have";
const OPENS = 'opens something here for a while, and nothing on the new server';

export const LEFT_TABLES: readonly LeftTable[] = [
  { table: schema.aiProviderKeys, is: 'stays', why: SEALED },
  { table: schema.connectorConnections, is: 'stays', why: SEALED },
  { table: schema.connectorApps, is: 'stays', why: SEALED },
  { table: schema.connectorSignIns, is: 'stays', why: SEALED },
  { table: schema.connectorRecords, is: 'stays', why: 'comes back once the tool is connected' },
  { table: schema.ltiPlatformKeys, is: 'stays', why: SEALED },
  { table: schema.ltiLaunches, is: 'stays', why: OPENS },
  { table: schema.ltiAccessTokens, is: 'stays', why: OPENS },
  { table: schema.ltiAssertions, is: 'stays', why: OPENS },
  { table: schema.scormLaunches, is: 'stays', why: OPENS },
  { table: schema.cmi5Launches, is: 'stays', why: OPENS },
  { table: schema.videoPlaybackGrants, is: 'stays', why: OPENS },
  { table: schema.personInvites, is: 'stays', why: OPENS },
  { table: schema.companySignUps, is: 'stays', why: OPENS },
  {
    table: schema.scimTokens,
    is: 'stays',
    why: 'a directory is connected again, with a new token',
  },
  { table: schema.orgUnitAncestors, is: 'made again', why: 'the database works it out from units' },
  { table: schema.orgUnitTreeVersions, is: 'made again', why: 'counts changes made on one server' },
  { table: schema.enrolmentRuleVersions, is: 'made again', why: 'counts changes on one server' },
];
