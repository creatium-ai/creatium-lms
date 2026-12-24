import { styled } from '@mui/material/styles';
import { Button, Dialog } from '@open-lms/maker-ui';
import { useState } from 'react';
import { GUIDES, LABELS } from '../_copy/options';
import { Prose } from './styles';

const LinkButton = styled('button')(({ theme }) => ({
  font: 'inherit',
  color: theme.maker.text.link,
  background: 'none',
  padding: 0,
  border: 0,
  cursor: 'pointer',
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  '&:hover': { textDecorationThickness: 2 },
}));
const Steps = styled('ol')(({ theme }) => ({
  paddingInlineStart: theme.maker.space.lg,
  margin: 0,
  '& li+li': { marginTop: theme.maker.space.md },
}));
export function ConnectionHelp({ method }: { method: keyof typeof GUIDES }) {
  const [open, setOpen] = useState(false);
  const { title, doc, steps } = GUIDES[method];
  const close = () => setOpen(false);
  return (
    <>
      <LinkButton
        type="button"
        aria-label={'How to connect ' + LABELS[method]}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        How to connect
      </LinkButton>
      <Dialog
        open={open}
        title={title}
        phone="sheet"
        onClose={close}
        actions={<Button onClick={close}>Done</Button>}
      >
        <Prose>
          <Steps>
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </Steps>
          <a
            href={'https://github.com/creatium-ai/creatium-lms/blob/main/docs/' + doc}
            target="_blank"
            rel="noopener noreferrer"
          >
            Setup guide ↗
          </a>
        </Prose>
      </Dialog>
    </>
  );
}
