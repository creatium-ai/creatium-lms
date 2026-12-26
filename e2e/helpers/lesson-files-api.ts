import { writeFile } from 'node:fs/promises';
import { expect, type APIRequestContext, type TestInfo } from '@playwright/test';
import type { LessonFilesControl } from '../mock-api/lesson-files';
import { anOfficeFile, type OfficeKind } from '../mock-api/office';
import { aPdf } from '../mock-api/pdf';
import { MOCK_API_PORT } from '../mock-api/personas';

const MOCK_API_URL = `http://localhost:${MOCK_API_PORT}`;

/** Holds back or refuses the lesson files of one test. */
export async function controlLessonFiles(
  request: APIRequestContext,
  token: string,
  command: LessonFilesControl,
): Promise<void> {
  const response = await request.post(`${MOCK_API_URL}/__lesson-files/control`, {
    params: { token },
    data: command,
  });
  expect(response.ok(), 'mock API took the command').toBe(true);
}

/** How many files the API kept, and how many were cut off on the way. */
export async function lessonFilesLog(
  request: APIRequestContext,
  token: string,
): Promise<{ kept: number; cut: number }> {
  const response = await request.get(`${MOCK_API_URL}/__lesson-files/log`, { params: { token } });
  expect(response.ok(), 'mock API answered').toBe(true);
  return (await response.json()) as { kept: number; cut: number };
}

/** Writes a PDF, made larger by `padding` bytes, and returns its path. */
export async function aPdfFile(testInfo: TestInfo, name: string, padding = 0): Promise<string> {
  const path = testInfo.outputPath(name);
  await writeFile(path, Buffer.concat([aPdf('Price list'), Buffer.alloc(padding, ' ')]));
  return path;
}

/** Writes a Word file or a slide deck, and returns its path. */
export async function anOfficePath(
  testInfo: TestInfo,
  name: string,
  kind: OfficeKind,
): Promise<string> {
  const path = testInfo.outputPath(name);
  await writeFile(path, anOfficeFile(kind));
  return path;
}
