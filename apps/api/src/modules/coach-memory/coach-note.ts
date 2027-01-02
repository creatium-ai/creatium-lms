import { type LaunchResultBody, type PracticeSkill } from '@open-lms/contracts';
import { type CoachNote } from '@open-lms/db';
import { cleanText } from './clean-text.js';

const MOST_SKILLS = 8;
const NAME = 80;
const IMPROVE = 160;

function cleanSkill({ name: sent, score, improve: line }: PracticeSkill): CoachNote['skills'] {
  const name = cleanText(sent, NAME);
  const improve = cleanText(line, IMPROVE);
  return name === null ? [] : [{ name, score, ...(improve !== null && { improve }) }];
}

/** What the page of a coach or roleplay said, as it may be kept for the next session. */
export const coachNoteOf = ({ score, skills = [] }: LaunchResultBody): CoachNote => ({
  score: score ?? null,
  skills: skills.slice(0, MOST_SKILLS).flatMap(cleanSkill),
});
