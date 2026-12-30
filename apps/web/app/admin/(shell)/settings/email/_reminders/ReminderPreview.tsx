'use client';

import { BookIcon, Button, Dialog, IconTile } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import * as S from './preview-styles';
import { Footer } from './styles';

const COURSES = [
  { name: 'Code of conduct', due: 'Was due yesterday · December 26, 2026', action: 'Continue' },
  { name: 'Fire safety basics', due: 'Due tomorrow · December 28, 2026', action: 'Continue' },
  { name: 'Lifting safely', due: 'Due in 3 days · December 30, 2026', action: 'Start' },
];

/** A sample only. No learner data, links or email actions. */
function Sample(): JSX.Element {
  return (
    <S.Email>
      <S.Sender>
        <IconTile>
          <BookIcon />
        </IconTile>
        Northwind Learning
      </S.Sender>
      <div>
        <S.Heading>Hi Amira,</S.Heading>
        <S.Note>You have 3 courses to complete at Northwind Learning.</S.Note>
      </div>
      <S.Courses>
        {COURSES.map(({ name, due, action }, index) => (
          <S.Course key={name}>
            <div>
              <S.Name>{name}</S.Name>
              <S.Note data-late={index === 0 || undefined}>{due}</S.Note>
            </div>
            <S.Action data-main={index === 0 || undefined}>{action}</S.Action>
          </S.Course>
        ))}
      </S.Courses>
      <S.Disclaimer>
        This is an automated message. Please do not reply.
        <br />
        You&apos;re receiving this because you have an account at Northwind Learning.
      </S.Disclaimer>
    </S.Email>
  );
}

export function ReminderPreview(): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <Footer>
      <Button type="button" variant="tertiary" edge="start" onClick={() => setOpen(true)}>
        See the learner email
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Reminder email preview"
        description="Sample courses only. No email will be sent."
        size="form"
        dividers
      >
        <Sample />
      </Dialog>
    </Footer>
  );
}
