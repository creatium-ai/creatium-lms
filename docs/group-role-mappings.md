# Map sign-in groups to LMS roles

An administrator can give everyone in a Keycloak, LDAP or SAML group an LMS role. For example, members of
`/Training/Editors` can be authors across the organisation, while members of `/Support/Leads`
can be managers over the Support unit and its descendants.

People need an LMS account first. You can add them by hand or [provision them with SCIM](scim.md).
Only the groups in the verified OIDC access token drive these mappings. Adding someone to an
LMS or SCIM group alone has no effect on their roles.

For courses, [link the directory path to an LMS group](sign-in-ldap.md#give-courses-to-a-directory-group).
This uses the same Keycloak mapper. A missing group claim withdraws mapped roles but
leaves course group membership unchanged.

## Configure Keycloak

The [shipped realm](../deploy/keycloak/lms-realm.json) includes a **Group Membership** mapper
on the `lms-web` client. **Full group path is on** so groups with the same name under
different parents remain distinct. A fresh import includes the mapper. For an existing realm,
add it to the client's dedicated scope with these settings.

| Setting                      | Value    |
| ---------------------------- | -------- |
| Name and token claim name    | `groups` |
| Full group path              | On       |
| Add to access token          | On       |
| Add to ID token and userinfo | Off      |

A `/` inside a group's own name is written `~/`. The top-level group `Region/Trainers` is
`/Region~/Trainers`, so it can't be mistaken for `Trainers` inside `Region`. The bundled
Keycloak start script turns this on. If you run your own Keycloak, set
`KC_SPI_GROUP__JPA__ESCAPE_SLASHES_IN_GROUP_PATH=true` and restart it before adding mappings.
Avoid group names that end in `~`: Keycloak doesn't escape that character.

For Keycloak and LDAP, check a test user's access token in the client scope settings. It should include
a claim such as `"groups": ["/Training/Editors", "/Support/Leads"]`.

Where [two-step sign-in is required](deploy.md#require-it-of-every-admin), assign the `lms-admin` realm
role to the Keycloak group for `admin`, `it_admin` or `auditor`. Members inherit it. Without it,
Keycloak skips the one-time code and the API withholds the role. `GET /me` then
answers with `adminNeedsCode`. Never put
`lms-admin` on a group that a school's sign-in can fill. For those people, assign it
[to each person by hand](sign-in-saml.md#two-step-sign-in-after-saml).

Anyone who can edit membership of a mapped group can give its LMS role. Import only the
groups you map. Every membership goes into the token, even for people with no mapped roles.
A few hundred groups can push request headers over Node's default 16 KiB limit and block access.

## Map a school's SAML groups

First [prepare Keycloak and upgrade any existing realm](sign-in-saml.md#prepare-keycloak).
Sign in through the school and check the `lms-web` access token. For example, a session with
the provider `work-sso` might include these claims.

```json
{
  "saml_idp": "work-sso",
  "saml_groups": {
    "work-sso": ["Science", "/Admins"],
    "other-school": ["Math"]
  }
}
```

Use `saml:<alias>:<exact group name>` in the existing `groupPath` field. For example, post
`{"groupPath":"saml:work-sso:Science","role":"author"}` to the endpoint below. Everything
after the second colon belongs to the name, including spaces, colons and slashes.

| Membership                        | `groupPath`             |
| --------------------------------- | ----------------------- |
| Keycloak or LDAP path `/Admins`   | `/Admins`               |
| School `work-sso` sends `/Admins` | `saml:work-sso:/Admins` |
| School `work-sso` sends `Admins`  | `saml:work-sso:Admins`  |

The API uses only the list for the session's school (`saml_idp`). In this example,
`other-school` grants nothing. A local login uses no school groups. Each mapping applies
within one organisation. All linked schools' lists count toward the 16 KiB request
header limit. Admins still need [local two-step sign-in](sign-in-saml.md#two-step-sign-in-after-saml).

## Manage mappings

Use an access token with `roles.manage` across the organisation. The account determines the
organisation. Only an admin can create, change or remove an `admin` or `it_admin` mapping. Keep a
directly granted admin account available in case the provider stops sending groups.

Set `API` to the LMS API base URL and `ADMIN_TOKEN` to the administrator's access token.
To grant a role across the organisation, omit `orgUnitId` or set it to `null`.

```sh
curl --fail-with-body "$API/admin/group-role-mappings" \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"groupPath":"/Training/Editors","role":"author"}'
```

The response includes the mapping's `id`. For a unit grant, get the unit ID from
`GET /org-units` and send a body like this one, replacing the example ID.

```json
{
  "groupPath": "/Support/Leads",
  "role": "manager",
  "orgUnitId": "11111111-1111-4111-8111-111111111111"
}
```

| Request                                  | Result                                                                                    |
| ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| `GET /admin/group-role-mappings`         | Lists the organisation's mappings in `items`, each with its unit's `orgUnitName`.         |
| `POST /admin/group-role-mappings`        | Creates one mapping and returns it with status 201.                                       |
| `GET /admin/group-role-mappings/{id}`    | Returns one mapping.                                                                      |
| `PATCH /admin/group-role-mappings/{id}`  | Changes one or more of `groupPath`, `role` and `orgUnitId`. Use `null` to clear the unit. |
| `DELETE /admin/group-role-mappings/{id}` | Removes the mapping and returns 204.                                                      |

To keep a change that another admin made meanwhile, say which role you saw: `seenRole` in the body
of `PATCH`, or `?seenRole=author` on `DELETE`. When the mapping gives another role by now, the
answer is 409 with a detail at `seenRole`, and nothing changes. A `PATCH` that asks only for
what is there already still succeeds, so you can repeat a request whose answer was lost.

The whole `groupPath` must match exactly, including case, and fit in 512 characters.
Keycloak paths need a leading slash and a name in every segment. A parent path does not
match a child path. Unknown groups grant nothing. A group can have multiple mappings.
Repeating the same path, role and scope returns 409.

The organisation-wide roles are `author`, `manager`, `auditor`, `admin` and `it_admin`. The last
two allow the same, everything, and the admin area shows both as **Admin**. An
`auditor` reads people, progress and the audit log and changes nothing. Only `manager` can be
scoped to a unit. It grants `people.read` and `progress.read` within that subtree.
Move or remove its mapping before deleting the unit.

## Check access and removal

1. Sign in as a test member and call `GET /me`. Check `roles` and `permissions` for
   organisation-wide access and `unitRoles` for access over a unit.
2. Remove the person from the group, obtain a fresh token and call `GET /me` again.
   For SAML, sign out and sign in through the school again to refresh the imported names.
   Refreshing a token alone does not contact the school.
   The API checks the token on each authenticated request. An older, still-valid token can
   continue to grant the access it describes until it expires.
3. For Claude and ChatGPT, a mapped role counts for 24 hours after the person last signed in on the
   web. Your Keycloak has to send `auth_time`, which the `basic` client scope of `lms-web` adds.
   Without it a mapped role never counts there. See [the assistant guide](architecture/mcp-server.md#roles-and-sign-in-groups).
4. For [weekly manager emails](due-reminders.md#weekly-emails-to-team-managers), a mapped role counts
   for 7 days after the person last signed in on the web. This needs `auth_time` too. Someone who
   left the group can get one more email if they have not signed in since.

A missing, empty or malformed claim gives no memberships from that source. Valid memberships
from the other source still count. Each mapping has its own
grant source, `idp-group:{mapping-id}`. Losing a group removes only its grants. A role given
by hand or through another matching group stays. Repeating a request leaves unchanged grants
and the time they were given intact. Only the time of the last sign-in moves on.

Editing or deleting a mapping immediately withdraws its previous grants. A replacement takes
effect on each person's next authenticated request. The API refuses changes that would remove
your own last role-management permission or leave no active admin. Membership loss still
takes effect when a token omits the group.

The audit log keeps the actor, request ID, mapping ID, group path, role and unit for each
mapping change, including both versions of an edit. Each grant or withdrawal records the
person, mapping ID, role and unit. Token contents stay out of the log.
