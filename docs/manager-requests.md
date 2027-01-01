# Direct managers answer course requests

A course can be set to **Ask first**: somebody requests it, and
somebody else says yes or no. That is a person who can enroll people, until an admin turns on
**Settings → General → Direct managers answer course requests**.

- **Who answers.** The direct manager of the person who asked, as it is now. A new manager gets the
  requests that still wait, and is told of them.
- **Nobody to ask.** Without a direct manager, or with one who cannot sign in, the request goes to
  the people who can enroll others, as before. So it does when the manager is deactivated.
- **Where.** The manager gets one notification for the new requests of a course, and answers on the
  learner app's **Notifications** page. A reason for declining is optional.
- **No other right.** Being the direct manager opens nothing else. They see only requests of people
  who report to them, not those of people further down, and never their own.
- **Admins can still answer.** The course's People tab names the manager a request waits for. An
  admin can answer it there, so none gets stuck.
- **A full course.** Who is approved goes on the waitlist. The waitlist stays with the admins.

Two answers to one request come one after the other, and the second finds nothing to do. Each answer
is in the audit log under the name of the manager, and so is a change of the setting. The setting
does not come along when a company moves to another server.

## In the API

`GET` and `PUT /admin/course-requests` read and change the setting. `GET /me/team-requests` lists
what waits for the caller, and `POST /me/team-requests/:requestId/answer` takes `approve` and, to
decline, a `reason`. A request that is not theirs to answer is not found.
