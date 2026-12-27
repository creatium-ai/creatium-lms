'use client';

import { BookIcon, Button, Dialog, IconTile } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import * as S from './preview-styles';
import { Footer } from './styles';

const COURSES = [
  { name: 'Code of conduct', due: '1 day late, was due December 26', action: 'Continue' },
  { name: 'Fire safety basics', due: 'Due tomorrow, December 28', action: 'Continue' },
  { name: 'Lifting safely', due: 'Due in 3 days, December 30', action: 'Start' },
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
        <S.Heading>3 courses to finish</S.Heading>
        <S.Note>Hi Amira, pick up where you left off.</S.Note>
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
      <S.Sender>Open my courses</S.Sender>
      <S.Disclaimer>You get this because Northwind Learning gave you these courses.</S.Disclaimer>
    </S.Email>
  );
}

export function ReminderPreview(): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <Footer>
      <Button type="button" variant="tertiary" edge="start" onClick={() => setOpen(true)}>
        See the email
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
