import { expect, it } from 'vitest';
import { progressTool } from '../course-tools.js';

it('explains how to count required lessons left after completion', () => {
  expect(progressTool.description).toContain('required lessons left');
  expect(progressTool.description).not.toContain('new lessons');
});
