// What a launch of an outside tool answers. Its page is in tool-page.ts.
import type { CourseContent, LaunchResponse } from '@open-lms/contracts';
import { MOCK_API_PORT } from './personas.ts';

export const TOOL_START_PATH = '/__lti/start';

export const openTool = (content: CourseContent, launchId: string): Pick<LaunchResponse, 'lti'> =>
  content.kind === 'lti'
    ? {
        lti: {
          startUrl: `http://localhost:${MOCK_API_PORT}${TOOL_START_PATH}`,
          launchId,
          startKey: 'mock-start-key',
        },
      }
    : {};
