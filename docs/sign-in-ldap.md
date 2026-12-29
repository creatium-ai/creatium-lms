# Sign in with LDAP or Active Directory

Keycloak checks passwords against the directory. The apps still use OIDC with the public
`lms-web` client and PKCE. The directory stays read-only. Change passwords and profiles there.

Before the first sign-in, [provision the person](scim.md) or add them in the LMS. The verified
email in the token must match exactly one enabled, unlinked person. Keycloak groups can
[grant LMS roles through mappings](group-role-mappings.md) or
[give courses through an LMS group](#give-courses-to-a-directory-group).

## Connect the directory

The one-click image and development Compose stack import the `lms` realm on first start.
If your Keycloak has no `lms` realm, use **Create realm → Browse** in the admin console to
import [lms-realm.json](../deploy/keycloak/lms-realm.json) once. Check that the `lms-web`
redirect URIs and web origins match your web app.

Use **LDAPS** (normally port 636) in production. The hostname must match the server certificate.
For a private CA, mount its PEM certificate in `/opt/keycloak/conf/truststores/` on each
Keycloak instance and restart Keycloak. Check [Keycloak's truststore settings](https://www.keycloak.org/server/keycloak-truststore)
if the connection fails. A simple bind over plain LDAP exposes passwords on the network.

Run the installer from a trusted machine with Node 26. Supply these environment variables
through your secret manager or a private shell. Keep the connection details, credentials
and token out of version control and logs.

| Variable                               | Value                                                                                                                       |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `KEYCLOAK_URL`                         | Keycloak's HTTPS base URL, without `/realms/lms`                                                                            |
| `KEYCLOAK_ADMIN_TOKEN`                 | Short-lived admin access token with `manage-realm` and `manage-users` permissions for `lms`                                 |
| `LDAP_CONNECTION_URL`                  | LDAPS URL reachable **from Keycloak**                                                                                       |
| `LDAP_BIND_DN`, `LDAP_BIND_CREDENTIAL` | Distinguished name and password of a service account with read access to both subtrees                                      |
| `LDAP_USERS_DN`, `LDAP_GROUPS_DN`      | Base DNs for people and groups. Scope these to the entries you want to import                                               |
| `LDAP_VENDOR`                          | `openldap` (default) or `ad`                                                                                                |
| `LDAP_TRUST_EMAIL`                     | Defaults to `false`. Set to `true` only if the directory verifies ownership of `mail` and users cannot change it themselves |

For Active Directory, set `LDAP_VENDOR=ad` and use a URL such as `ldaps://dc.example.test:636`.
Use the service account's full DN, for example `CN=reader,CN=Users,DC=example,DC=test`.
The search bases can be parent OUs such as `OU=People,DC=example,DC=test` and
`OU=Groups,DC=example,DC=test`. Both include entries in child OUs.

With Trust Email off, configure email verification in Keycloak before linking LMS accounts.
For example, configure SMTP and enable **Realm settings → Login → Verify email**.

```sh
node scripts/apply-ldap.mjs
unset KEYCLOAK_ADMIN_TOKEN LDAP_BIND_CREDENTIAL
```

The installer creates `lms-ldap` from the [federation template](../deploy/keycloak/ldap.json),
syncs groups, runs a full user sync and prints the provider ID and counts. Check the counts
against the two subtrees. The installer refuses to overwrite an existing provider of that name.
If setup stops partway through, inspect **lms → User federation → lms-ldap**. Finish the
configuration there, test the connection and authentication, then repeat the syncs below.
Rotate the bind password in the same screen.

## Settings to check in Keycloak

| Setting               | OpenLDAP                    | Active Directory                               |
| --------------------- | --------------------------- | ---------------------------------------------- |
| Vendor                | Other                       | Active Directory                               |
| Username / RDN / UUID | `uid` / `uid` / `entryUUID` | `sAMAccountName` / `cn` / `objectGUID`         |
| User object classes   | `inetOrgPerson`             | `person,organizationalPerson,user`             |
| User filter           | None                        | `(objectCategory=person)` to exclude computers |
| Group object class    | `groupOfNames`              | `group`                                        |

Both use subtree search, simple authentication, `READ_ONLY` edit mode, **Import users** on
and **Sync registrations** off. The attribute mappers read `mail`, `givenName` and `sn` into
email, first name and last name. For AD, the installer replaces the generated full-name
mapper and keeps the MSAD account controls mapper.

AD accounts disabled through `userAccountControl` cannot sign in. With this read-only provider,
an enabled account marked **User must change password at next logon** (`pwdLastSet=0`) also
cannot sign in. Keycloak reports invalid credentials and does not add an `UPDATE_PASSWORD`
action. Change the password in AD before trying again.

The read-only group mapper uses `cn` for the group name and looks up direct membership by
user DN in `member`. Groups appear at the realm root. Two groups with the same `cn` under
`LDAP_GROUPS_DN` count as one group, even in different OUs. Anyone who can add members to
either can grant its roles and courses. Keep the base narrow and import only the groups you map.

To verify setup, inspect a synced user's profile and groups under
**Users**, then sign in to the web app with their directory username and password.

If an LMS role asks for a [code from an authenticator app](deploy.md#enrol-an-authenticator), a directory account
sets up the app at its first sign-in after the role, like an account with a Keycloak password. Whoever
knows the directory password at that moment can set it up, so give the role when the person is about
to sign in.

## Sync schedule

Keycloak syncs changed users every hour (3,600 seconds) and all users daily (86,400 seconds).
Adjust both periods under **User federation → lms-ldap → Synchronization settings**.
For new groups, open **Mappers → groups** and sync LDAP groups to Keycloak. The mapper leaves
existing groups in place when they disappear from LDAP. Use **Sync all users** on the provider
after changing attribute mappings. If a person moves between OUs within the users search
base, run a full sync. The same AD `objectGUID` keeps the same Keycloak user ID. Check sync
results for failed imports.

## Give courses to a directory group

This is off until an admin links a group. It uses the same
[Keycloak Group Membership mapper](group-role-mappings.md#configure-keycloak) as roles.
Check that `groups` in a test user's **access token** lists full paths. Use a group whose
membership you trust. The token does not say which Keycloak groups came from LDAP.
A local Keycloak member of the same group gets the same courses.

1. In **People → Groups**, open a group made by hand or create one. Check its current
   members first. Everyone in the LMS group will get the courses.
2. Choose **Link directory group**, enter the exact path, such as `/Support`, and choose
   **Save link**. One path can link to one group per company. Each group can have one link.
3. Choose **Give a course**. Repeat for other courses. Learning paths already assigned
   to this LMS group work too.
4. Have a test member sign in. Check for **From the directory** on the member list and
   check their courses. Remove them in the directory, check the new token and try again.
   Test leaving the last group too. The mapper needs to send an empty list in that case.

### When courses change

Keycloak's scheduled sync does not write to the LMS. On each authenticated web API
request, the LMS checks the verified token for **one person in the company they opened**.
After a directory change, the person needs a token that shows it. With the shipped realm
a token lasts five minutes, so a change arrives within about that time while they use the
LMS. A list from a token older than the one applied last is ignored, so a second browser
cannot bring an old list back. Assistant requests never update memberships.

Until an admin links a group, this costs nothing. In a company with a link, each request
reads once, and writes only when the person's list has changed. If another large change is
running in the company, the person gets in after at most a few seconds and their next
request tries again. The API log then says `directory groups left for the next request`.

People who never sign in get nothing through the link. People who stop signing in keep
their last memberships. Use [SCIM](scim.md) to send changes without waiting for sign-in,
or assign courses by hand. To stop all access for someone who leaves, deactivate their LMS account.

- Paths match exactly, including case and spaces, up to 512 characters. `/Sales/West`
  does not match `/Sales`. The LMS never expands nested groups. The shipped LDAP mapper
  reads direct members. School group names in `saml_groups` do not count.
- An explicit `"groups": []` clears that person's memberships from these links. A missing
  claim, a non-list, even one invalid path or more than 500 entries leaves them unchanged.
  Duplicates count toward the limit. A large token may hit the 16 KiB request header limit
  first. Send the full list every time. A shortened list of valid paths looks complete.
- The member list shows each person once. The link writes its own membership with source
  `directory` and source ID `keycloak`. Adding or removing someone by hand or through
  SCIM changes only that source. A course stays if assigned by hand or still given by
  another rule or path. Removed courses keep their progress.
- Renaming the LMS group keeps the link. If the directory group changes its name or
  disappears, check what Keycloak still sends. It can keep old groups.
  Choose **Edit directory link** to replace the path or **Unlink** to stop using it. Either action
  removes the old link's memberships immediately, even for absent people. A new path
  takes effect as each person returns. Unlink an old path before reusing its name.
- Groups created by SCIM stay under SCIM control. Assign courses to those groups directly.

### Manage the link by API

With `people.manage` across the company, read `GET /groups/{id}`. On a group made by
hand, `directoryPath` is the path or `null`. Lists and other readers omit it. Send
`PATCH /groups/{id}` with the value you saw in `was.directoryPath`. For a first link, send

```json
{ "directoryPath": "/Support", "was": { "directoryPath": null } }
```

To unlink, send `{"directoryPath":null,"was":{"directoryPath":"/Support"}}`.
A stale value, a path in use or a group kept by a sync returns 409. Read the group
again before changing it. Repeating an edit that already succeeded is safe.
An unknown group or one in another company returns 404.

## Test without a live directory

`node --test scripts/__tests__/ldap.test.mjs scripts/__tests__/ldap-ad.test.mjs` checks the template, Admin REST
requests, certificate generation, failure cleanup and rejected sign-ins without Docker.

Run the integration tests with Docker Compose, Node 26, OpenSSL, curl and jq.

- `bash scripts/__tests__/ldap-test.sh` runs the OpenLDAP fixture (GitHub Actions job `ldap-sign-in`).
- `bash scripts/__tests__/ldap-ad-test.sh` builds a disposable Samba AD domain controller from Debian
  packages (job `ldap-ad-sign-in`). It checks LDAPS with an unrelated CA and the issuing CA,
  nested OUs, computer exclusion, group membership, account controls and a move between OUs.

Each test creates its own Compose project, generated passwords and disposable OIDC client.
Only the test client gets the password grant.
