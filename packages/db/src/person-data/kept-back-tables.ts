import * as schema from '../schema.js';
import { type KeptBackTable } from './types.js';

const OPENS = 'opens a lesson for a while, and says nothing that the attempt does not';
const MADE_IT = 'belongs to the company, and only says who put it there';

/** Tables that name a person, or something that could be one, and are not in the file. */
export const KEPT_BACK_TABLES: readonly KeptBackTable[] = [
  { table: schema.googleAccounts, is: 'sign_in', why: 'ties a Google account to a sign-in' },
  { table: schema.vouchedAccounts, is: 'sign_in', why: 'says which service signs an account in' },
  { table: schema.personInvites, is: 'sign_in', why: 'an invitation, with the hash of its link' },
  { table: schema.pendingImportCodes, is: 'sign_in', why: 'tracks unfinished sign-in setup' },
  { table: schema.calendarLinks, is: 'sign_in', why: 'the hash of a link that needs no sign-in' },
  { table: schema.companySignUps, is: 'sign_in', why: 'a sign-up that waits for its code' },
  { table: schema.companyJoinRequests, is: 'sign_in', why: 'somebody who is not in yet' },
  { table: schema.companySignUpWrongCodes, is: 'sign_in', why: 'limits guessing of codes' },
  { table: schema.connectorSignIns, is: 'sign_in', why: 'somebody on their way to a service' },
  { table: schema.ltiChoices, is: 'short_lived', why: OPENS },
  { table: schema.ltiLaunches, is: 'short_lived', why: OPENS },
  {
    table: schema.ltiSharedPeople,
    is: 'sign_in',
    why: 'the id of somebody who comes from another LMS, which lets them in',
  },
  { table: schema.ltiSharedVisits, is: 'sign_in', why: 'the hashes that let them in for a while' },
  { table: schema.scormLaunches, is: 'short_lived', why: OPENS },
  { table: schema.cmi5Launches, is: 'short_lived', why: OPENS },
  { table: schema.videoPlaybackGrants, is: 'short_lived', why: OPENS },
  { table: schema.mailTestAttempts, is: 'short_lived', why: 'counts test emails of a few minutes' },
  {
    table: schema.connectorRecords,
    is: 'services',
    why: "titles of a service's own records, with the email of everyone who may read them",
  },
  { table: schema.organisations, is: 'company', why: 'the company, with the account that made it' },
  { table: schema.companyMoves, is: 'company', why: 'a move of the company, and who began it' },
  { table: schema.companyArrivals, is: 'company', why: 'a move of the company, and who began it' },
  { table: schema.aiProviderKeys, is: 'company', why: 'a key of the company, and who changed it' },
  { table: schema.creatiumKeys, is: 'company', why: 'a key of the company, and who changed it' },
  { table: schema.mailSettings, is: 'company', why: 'the mail server, and who changed it' },
  {
    table: schema.meetingServers,
    is: 'company',
    why: 'the meeting server, and who changed it',
  },
  { table: schema.courses, is: 'company', why: 'belongs to the company, and says who deleted it' },
  {
    table: schema.creatiumCourses,
    is: 'company',
    why: 'belongs to the company, and says who asked',
  },
  {
    table: schema.madePictures,
    is: 'company',
    why: 'counts company picture requests and holds a temporary preview for the editor',
  },
  {
    table: schema.messageConversations,
    is: 'company',
    why: 'says who wrote to whom. What the person wrote is given, without the name of the other one',
  },
  {
    table: schema.messageReports,
    is: 'company',
    why: 'a message somebody reported to the admins, with what the other one wrote',
  },
  {
    table: schema.notifications,
    is: 'company',
    why: 'the words of a notice for many people; what one person got is in their receipts',
  },
  { table: schema.videos, is: 'company', why: MADE_IT },
  { table: schema.lessonFiles, is: 'company', why: MADE_IT },
  { table: schema.lessonPageVersions, is: 'company', why: MADE_IT },
  { table: schema.libraryItems, is: 'company', why: MADE_IT },
  { table: schema.questions, is: 'company', why: MADE_IT },
  { table: schema.scormPackages, is: 'company', why: MADE_IT },
  { table: schema.cmi5Packages, is: 'company', why: MADE_IT },
];
