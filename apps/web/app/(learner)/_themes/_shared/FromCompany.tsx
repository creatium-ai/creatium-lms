import type { JSX } from 'react';
import type { SettingsProps } from '../types';
import { CoachMemory } from './CoachMemory';
import { MyBadges } from './MyBadges';
import { MyPolicies } from './MyPolicies';
import { NoticeSwitches } from './NoticeSwitches';
import { PriorLearning } from './PriorLearning';

type Given = Pick<
  SettingsProps,
  'coachMemory' | 'badges' | 'notices' | 'policies' | 'priorLearning'
>;

/** What is kept about the person, what they have from the company, and what it tells them. */
export const FromCompany = (given: Given): JSX.Element => (
  <>
    {given.coachMemory ? <CoachMemory current={given.coachMemory} /> : null}
    {given.badges ? <MyBadges {...given.badges} /> : null}
    {given.notices ? <NoticeSwitches items={given.notices} /> : null}
    {given.policies ? <MyPolicies items={given.policies} /> : null}
    {given.priorLearning ? <PriorLearning items={given.priorLearning} /> : null}
  </>
);
