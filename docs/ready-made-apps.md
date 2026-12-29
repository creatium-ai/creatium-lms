# Ready-made apps

For whoever runs the server. Set up an app at a service once, and every company on the server can
offer that service to its learners: an admin turns it on, and enters nothing. Learners still connect
their own accounts, and what is read is shown to them only.

This is optional. Without any of these settings, each company
[makes its own app](connectors.md#offer-a-connector).

## Set one up

1. Turn connectors on, as in [connectors](connectors.md).
2. Make an app at the service. Its return address is `https://lms.example.com/connections/return`,
   with the address of your own LMS. If you set `CONNECTOR_RETURN_URL`, use that address instead.
   See the notes below.
3. Set the app's client ID and client secret on the API, and restart it. For Linear:

   ```bash
   CONNECTOR_APP_LINEAR_ID=...
   CONNECTOR_APP_LINEAR_SECRET=...
   ```

   With Helm, put them in the API Secret. The log line `connectors on` lists the services that have a
   ready-made app. When one of the two is missing or has a space in it, the log says so, and only that
   service is left out.

The settings live on the server only. They are not in the database, not in any answer of the API and
not in a log. Browsers see the client ID in the address of the service's sign-in page, as with every
app of this kind.

## The services

The scopes and permissions of each app are the same as for
[a company's own](connectors.md#offer-a-connector). It also has to be open to other companies:

| Service          | Settings start with              | Also needed                                                                                                     |
| ---------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Linear           | `CONNECTOR_APP_LINEAR`           | Make the application public                                                                                     |
| GitHub           | `CONNECTOR_APP_GITHUB`           | Let any account install the GitHub App. Each company installs it once, for its own repositories                 |
| Notion           | `CONNECTOR_APP_NOTION`           | Allow any workspace. This cannot be changed later                                                               |
| Jira             | `CONNECTOR_APP_JIRA`             | Turn on sharing. Atlassian warns people until it has approved the app                                           |
| OneDrive         | `CONNECTOR_APP_ONEDRIVE`         | Accounts in any organizational directory, and a verified publisher. A company's admin may have to allow it once |
| Outlook Calendar | `CONNECTOR_APP_OUTLOOK_CALENDAR` | The same app as OneDrive can serve both                                                                         |
| Google Calendar  | `CONNECTOR_APP_GOOGLE_CALENDAR`  | Google's verification of the app                                                                                |
| Google Drive     | `CONNECTOR_APP_GOOGLE_DRIVE`     | Google's verification and a security assessment every year                                                      |

HubSpot and Salesforce limit apps that several companies use, so there each company makes its own.

## Which app is used

- A company that saved its own app uses that one, whatever the server has.
- Otherwise it uses the ready-made one, once its admin has turned the service on. Until then its
  learners do not see the service.
- When an admin changes from one to the other, the people of that company connect again. A sign-in
  works only with the app it was made through.

## Change or remove one

- **A new secret** for the same app: set it and restart. Nobody has to do anything.
- **Another app**, with another client ID: the people who connected through the old one are asked to
  connect again.
- **Remove it:** delete both settings and restart. Nothing is read any more, and nobody new can
  connect. People see that it does not work and can disconnect. After seven days, what was kept for
  their connections is deleted. Put the settings back within that time, and everything goes on.

One company turning a service off, or one person disconnecting, changes nothing for anyone else. For
that reason the LMS deletes a token of a ready-made app but does not ask the service to forget it:
some services would then forget the app for that account everywhere. People can remove the app in
their account settings at the service.
