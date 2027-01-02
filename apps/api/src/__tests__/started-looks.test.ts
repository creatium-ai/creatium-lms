import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Each of these is tested on its own, where it lives. Nothing else notices one that the server no
// longer starts, and starting the server here would need all that it connects to.
const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const source = read('../index.ts') + read('../jobs/start.ts');

describe('the server', () => {
  it.each([
    'logMistypedSettings',
    'startJobs',
    'startMovingIn',
    'startMailQueue',
    'startPageSweep',
    'startPreviewSweep',
    'startMemoryCleanUp',
    'startNextCourses',
    'startMailSweep',
    'startNotificationSweep',
    'startReadyCourses',
    'startLtiScores',
    'startConnectorSync',
    'startCreatiumCourses',
    'startMoveLimit',
    'startVideoSweep',
    'startLessonFileSweep',
    'startPreviewSweep',
    'startPackageSweep',
    'startOldUploadSweep',
  ])('calls %s', (name) => {
    // At the start of a statement, so a line that is commented out does not count.
    expect(source).toMatch(
      new RegExp(String.raw`^\s*(const \w+ = (\w+ && )?)?(started\('[\w-]+', )?${name}\(`, 'm'),
    );
  });
});
