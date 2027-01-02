# Online meetings

A classroom session can be online in a meeting room of its own. The rooms are on your own
[BigBlueButton](https://bigbluebutton.org) server, version 2.4 or later. Without one, an author can still
paste the link of any other meeting.

## Set up the server

An online meeting needs two settings that an [AI provider](ai-provider.md#set-up-the-server) can use too:
`CONNECTOR_SECRETS_KEY`, which encrypts the saved secret, and `CONTEXT_INSTALL_MODE=connected`, because the
names of people leave this server.

The API has to reach the BigBlueButton server over https, with a certificate it trusts. That server may be
inside your own network. It can never be the machine that the API runs on. Where anyone can
[open a company](deploy.md#let-a-company-sign-itself-up) (`COMPANY_SIGN_UP=true`), it has to be on the internet.

## Connect

1. On the BigBlueButton server, run `bbb-conf --secret`. It prints an address and a secret.
2. In **Settings > Connections > Online meetings**, paste both. **Check connection** asks the server
   whether it accepts the secret. It makes no meeting and saves nothing.
3. **Save**. The secret is encrypted and never shown again. Another address needs the secret again.

## Use it

An author adds a date to a classroom session and turns on **Online, in our meeting room**.

- **Join online** opens 15 minutes before the start and is there until the end. The room itself stays
  open for an hour after that, so nobody is thrown out of a session that runs over.
- **Learners** need a place on the date. They come in as viewers.
- **Whoever marks who came** comes in as a moderator, from the date in the course or its report. That
  needs the right to see progress. Someone who only plans the dates sees how many people come.
- **Everyone joins through the LMS.** The address of the room is made for one person at that moment. It is
  in no email and in no calendar file.
- **Who joined** is written beside each name in the list of the date, as a hint. It marks nobody: a person
  still chooses who was there.

Canceling a date, or giving up a place, closes the way in. It takes nobody out of a room they are in
already: a moderator can do that.

## What the meeting server learns

The title of the lesson, and the name and role of each person who joins. Someone without a name here comes in
as "Participant". Their email and id are never sent.

Recording is off, and the button that starts one is not there. There is no setting for it. What the
administrator of the BigBlueButton server changes there is outside of this LMS.

The address that opens the room is good for the person who asked, but BigBlueButton does not check who uses
it. Somebody who copies theirs to someone else lets them in under their own name until the room closes.

## Change or remove it

When you remove the server, the dates in its room stay. Nobody can join them until a server is connected
again. An author is offered the room only where it can be opened. To change the install key, see
[AI provider](ai-provider.md#change-the-install-key): the log says `meeting server secrets sealed again`.
