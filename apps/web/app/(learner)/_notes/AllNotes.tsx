'use client';

import type { LearnerNote } from '@open-lms/contracts';
import { SearchField } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { ActionLink, VisuallyHidden } from '../../admin/_ui/parts';
import { coursePath, itemPath, MY_COURSES_PATH, MY_COURSES_TITLE } from '../_ui/routes';
import styles from './all-notes.module.css';
import { byCourse, findNotes, type NotesOfCourse } from './by-course';
import { NOTES_COPY as C } from './copy';
import { NoteItem } from './NoteItem';
import * as S from './styles';
import { useNoteList } from './use-notes';

type List = ReturnType<typeof useNoteList>;

/** The lesson, as a way in while the course is open. */
function From({ course, lesson }: LearnerNote): JSX.Element | null {
  if (course === null || lesson === null || lesson.title === course.title) {
    return null;
  }
  return course.isOpen && lesson.id !== null ? (
    <ActionLink className={styles.lesson} href={itemPath(course.id, lesson.id)}>
      {lesson.title}
    </ActionLink>
  ) : (
    <S.Small>{lesson.title}</S.Small>
  );
}

function CourseName({ course }: Pick<NotesOfCourse, 'course'>): JSX.Element {
  if (course === null) {
    return <h2>{C.others}</h2>;
  }
  return (
    <h2>
      {course.isOpen ? (
        <ActionLink href={coursePath(course.id)}>{course.title}</ActionLink>
      ) : (
        course.title
      )}
    </h2>
  );
}

function OfCourse({ course, notes, list }: NotesOfCourse & { list: List }): JSX.Element {
  return (
    <section>
      <CourseName course={course} />
      {course === null ? <S.Small>{C.othersWhy}</S.Small> : null}
      <ul>
        {notes.map((note) => (
          <li key={note.id} className={styles.card}>
            <NoteItem
              note={note}
              from={<From {...note} />}
              onKept={list.keep}
              onRemoved={list.remove}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Everything a person wrote, by course. The search stays here: no server hears its words. */
export function AllNotes({ first }: { first: readonly LearnerNote[] }): JSX.Element {
  const list = useNoteList(first);
  const [query, setQuery] = useState('');
  const found = findNotes(list.items, query);
  const isEmpty = list.items.length === 0;
  return (
    <div className={styles.notes}>
      <ActionLink href={MY_COURSES_PATH}>Back to {MY_COURSES_TITLE}</ActionLink>
      <h1>{C.all}</h1>
      <S.Small>{C.onlyYou}</S.Small>
      {isEmpty ? (
        <p>{C.nothing}</p>
      ) : (
        <SearchField
          aria-label={C.search}
          placeholder={C.search}
          value={query}
          onChange={setQuery}
        />
      )}
      <VisuallyHidden role="status">
        {query.trim() === '' ? '' : `${found.length} found`}
      </VisuallyHidden>
      {!isEmpty && found.length === 0 ? <p>{C.noMatch}</p> : null}
      {byCourse(found).map((group) => (
        <OfCourse key={group.course?.id ?? 'others'} {...group} list={list} />
      ))}
    </div>
  );
}
