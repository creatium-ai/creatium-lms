import { oneOf } from './audit-roles.js';

export const SURVEY_FIELDS = ['enabled', 'withNames', 'questions'] as const;
export type SurveyField = (typeof SURVEY_FIELDS)[number];
export type SurveyChange = { changed: SurveyField[] };

export const surveyChange = ({ changed }: SurveyChange): SurveyChange => ({
  changed: changed.map((field) => oneOf(SURVEY_FIELDS, field, 'a changed field')),
});
