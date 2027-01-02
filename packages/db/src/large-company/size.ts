/** How much of everything one made-up company has. */
export interface CompanySize {
  people: number;
  divisions: number;
  departmentsEach: number;
  teamsEach: number;
  groups: number;
  courses: number;
  modulesEach: number;
  lessonsEach: number;
  /** How many times a person is offered a course. Popular ones come up again, so they have fewer. */
  coursesOffered: number;
  paths: number;
}

export interface Company extends CompanySize {
  /** Part of every id, so that two companies never share one. Lower-case letters only. */
  key: string;
  name: string;
}

const LARGE: Company = {
  key: 'large',
  name: 'Large sample company',
  people: 10_000,
  divisions: 10,
  departmentsEach: 10,
  teamsEach: 5,
  groups: 60,
  courses: 200,
  modulesEach: 3,
  lessonsEach: 2,
  coursesOffered: 11,
  paths: 12,
};

/** Beside the large one: what is read for either must never hold a row of the other. */
const SMALL: Company = {
  ...LARGE,
  key: 'small',
  name: 'Small sample company',
  people: 300,
  divisions: 2,
  departmentsEach: 2,
  teamsEach: 3,
  groups: 5,
  courses: 20,
  paths: 3,
};

export const COMPANIES: readonly Company[] = [LARGE, SMALL];
