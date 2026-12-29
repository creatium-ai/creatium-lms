import {
  ChangedDetails,
  ChangedModule,
  CourseParams,
  DraftDetailsBody,
  DraftModuleBody,
  DraftModuleChangeBody,
  ModuleParams,
} from '@open-lms/contracts';
import { type Api } from '../http/route.js';
import { type Answer, answerTo, type DraftNeeds, orWaits } from './draft-answers.js';
import { registerDraftLessons } from './draft-lessons.js';
import { addModuleTool, changeModuleTool, updateDetailsTool } from './draft-tools.js';

const ACCESS = 'courses.manage';
const DRAFT = '/courses/:courseId/draft';
const OF_MODULES = ['not_found', 'conflict', 'modules_changed'] as const;

function registerDetails(api: Api, answer: Answer): void {
  api.route({
    method: 'post',
    path: `${DRAFT}/details`,
    access: ACCESS,
    params: CourseParams,
    body: DraftDetailsBody,
    response: orWaits(ChangedDetails),
    errors: ['not_found', 'conflict'],
    mcp: updateDetailsTool,
    handler: (input) => answer(input, { kind: 'details', params: input.params, body: input.body }),
  });
}

function registerNewModule(api: Api, answer: Answer): void {
  api.route({
    method: 'post',
    path: `${DRAFT}/modules`,
    access: ACCESS,
    params: CourseParams,
    body: DraftModuleBody,
    response: orWaits(ChangedModule),
    errors: OF_MODULES,
    mcp: addModuleTool,
    handler: (input) =>
      answer(input, { kind: 'new_module', params: input.params, body: input.body }),
  });
}

function registerModule(api: Api, answer: Answer): void {
  api.route({
    method: 'post',
    path: `${DRAFT}/modules/:moduleId`,
    access: ACCESS,
    params: ModuleParams,
    body: DraftModuleChangeBody,
    response: orWaits(ChangedModule),
    errors: OF_MODULES,
    mcp: changeModuleTool,
    handler: (input) => answer(input, { kind: 'module', params: input.params, body: input.body }),
  });
}

/**
 * What an assistant changes in a course that isn't published, one small change at a time. A person
 * looks at it and publishes. The editor of the web app has routes of its own, for whole lists.
 */
export function registerDraftChanges(api: Api, needs: DraftNeeds): void {
  const answer = answerTo(needs);
  registerDetails(api, answer);
  registerNewModule(api, answer);
  registerModule(api, answer);
  registerDraftLessons(api, answer);
}
