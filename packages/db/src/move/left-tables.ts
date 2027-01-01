import * as schema from '../schema.js';
import { type LeftTable } from './types.js';

const SEALED = "locked with this server's key, which the new server does not have";
const OPENS = 'opens something here for a while, and nothing on the new server';
const MADE_AGAIN = 'made again';
const NO_EMAIL = 'the new server may have no email';

export const LEFT_TABLES: readonly LeftTable[] = [
  { table: schema.backgroundJobs, is: 'stays', why: 'records work on this server' },
  { table: schema.aiProviderKeys, is: 'stays', why: SEALED },
  { table: schema.coursePictureSettings, is: 'stays', why: 'needs the AI key, which stays too' },
  { table: schema.madePictures, is: 'stays', why: 'counts what was made in the last days' },
  { table: schema.creatiumKeys, is: 'stays', why: SEALED },
  { table: schema.meetingServers, is: 'stays', why: SEALED },
  {
    table: schema.creatiumCourses,
    is: 'stays',
    why: 'follows courses being made; a finished one moves as a course',
  },
  // One for the whole server, and read only while a single company is on it.
  { table: schema.mailSettings, is: 'stays', why: SEALED },
  { table: schema.mailTestAttempts, is: 'stays', why: 'counts test emails of the last minutes' },
  // So nobody is told of all their courses again when a company moves in.
  { table: schema.courseEmailSettings, is: 'stays', why: NO_EMAIL },
  { table: schema.dueReminderSettings, is: 'stays', why: NO_EMAIL },
  { table: schema.courseBackupSettings, is: 'stays', why: 'the new server may have no storage' },
  { table: schema.courseBackups, is: 'stays', why: 'names copies in the old storage' },
  { table: schema.courseBackupChecks, is: 'stays', why: 'says when this server made a copy' },
  { table: schema.mailQueue, is: 'stays', why: 'is sent, or was, by this server' },
  { table: schema.pendingImportCodes, is: 'stays', why: 'sign-in setup for this server' },
  { table: schema.mailQueueTurn, is: 'stays', why: 'whose turn it is on this server' },
  { table: schema.mailQueueLook, is: 'stays', why: 'when this server last sent emails' },
  { table: schema.connectorConnections, is: 'stays', why: SEALED },
  { table: schema.connectorApps, is: 'stays', why: SEALED },
  { table: schema.connectorSignIns, is: 'stays', why: SEALED },
  { table: schema.connectorRecords, is: 'stays', why: 'comes back once the tool is connected' },
  { table: schema.ltiPlatformKeys, is: 'stays', why: SEALED },
  { table: schema.ltiChoices, is: 'stays', why: OPENS },
  { table: schema.ltiLaunches, is: 'stays', why: OPENS },
  { table: schema.ltiAccessTokens, is: 'stays', why: OPENS },
  { table: schema.ltiAssertions, is: 'stays', why: OPENS },
  { table: schema.webhooks, is: 'stays', why: SEALED },
  { table: schema.webhookSubjects, is: 'stays', why: 'belong to the webhooks, which stay' },
  { table: schema.webhookDeliveries, is: 'stays', why: 'are sent, or were, by this server' },
  {
    table: schema.ltiSharedCourses,
    is: 'stays',
    why: 'the other LMS knows the address of this server, and needs the new one',
  },
  { table: schema.ltiSharedPeople, is: 'stays', why: 'belongs to a course shared from here' },
  { table: schema.ltiSharedVisits, is: 'stays', why: OPENS },
  { table: schema.scormLaunches, is: 'stays', why: OPENS },
  { table: schema.cmi5Launches, is: 'stays', why: OPENS },
  { table: schema.videoPlaybackGrants, is: 'stays', why: OPENS },
  {
    table: schema.packageLeftovers,
    is: 'stays',
    why: 'names files to remove from the old storage',
  },
  { table: schema.personInvites, is: 'stays', why: OPENS },
  { table: schema.pushDevices, is: 'stays', why: 'devices register with each server separately' },
  { table: schema.calendarLinks, is: 'stays', why: OPENS },
  { table: schema.companyMoves, is: 'stays', why: OPENS },
  { table: schema.companyArrivals, is: 'stays', why: SEALED },
  { table: schema.companySignUps, is: 'stays', why: OPENS },
  { table: schema.companyRegistrations, is: 'stays', why: NO_EMAIL },
  { table: schema.companyJoinRequests, is: 'stays', why: OPENS },
  { table: schema.companySignUpWrongCodes, is: 'stays', why: 'limits guessing on one server' },
  {
    table: schema.scimTokens,
    is: 'stays',
    why: 'a directory is connected again, with a new token',
  },
  { table: schema.signInServices, is: 'stays', why: 'names a service of the old sign-in server' },
  { table: schema.vouchedAccounts, is: 'stays', why: 'names accounts of the old sign-in server' },
  { table: schema.googleAccounts, is: 'stays', why: 'names accounts of the old sign-in server' },
  { table: schema.orgUnitAncestors, is: MADE_AGAIN, why: 'the database works it out from units' },
  { table: schema.orgUnitTreeVersions, is: MADE_AGAIN, why: 'counts changes made on one server' },
  { table: schema.enrolmentRuleVersions, is: MADE_AGAIN, why: 'counts changes on one server' },
];
