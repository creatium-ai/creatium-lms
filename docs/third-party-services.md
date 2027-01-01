# Services the install runs

`scripts/check-licenses.mjs` covers npm packages only. These are the container images the
Compose setup runs, with their licences. Check this list whenever an image changes.

| Service             | Image                              | Licence                 | Why this one                                                                          |
| ------------------- | ---------------------------------- | ----------------------- | ------------------------------------------------------------------------------------- |
| Database            | `postgres:17`                      | PostgreSQL (permissive) |                                                                                       |
| Cache, queues       | `valkey/valkey:9`                  | BSD-3-Clause            | Redis 7.4 moved to RSAL/SSPL (Redis 8 added AGPL as a third option); Valkey stays BSD |
| File store (S3 API) | `chrislusf/seaweedfs:4.59`         | Apache-2.0              | MinIO's community images stopped in 2025 and the repo is archived                     |
| Sign-in, SSO, SCIM  | `quay.io/keycloak/keycloak:26.8.4` | Apache-2.0              |                                                                                       |
| HTTPS (optional)    | `caddy:2.11.9`                     | Apache-2.0              | Gets and renews its own certificates                                                  |

The `ldap-test` profile also uses `osixia/openldap:1.5.0` for a disposable directory.
[OpenLDAP](https://www.openldap.org/software/release/license.html) uses the OpenLDAP Public
License and the [image scripts](https://github.com/osixia/container-openldap/blob/v1.5.0/LICENSE)
use MIT.

## Packages with parts under another license

The license check reads what a package says of itself. This one also holds parts under others.

| Package                | Says it is | Also holds                                                | Where its notices are              |
| ---------------------- | ---------- | --------------------------------------------------------- | ---------------------------------- |
| `h5p-standalone` 3.8.2 | MIT        | The H5P core (GPL-3.0), jQuery (MIT), two fonts (OFL-1.1) | `apps/api/licenses/h5p-player.txt` |

The API serves it unchanged from the content address, with the license texts beside it.

## Services outside the install

None is called until an admin sets it up. Each is the customer's own account, under that
provider's terms.

| Service                                   | Called when                                                                                                                |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| OpenAI, Anthropic, Google or Azure OpenAI | An admin saved a key for it, and checks it or puts it in use ([AI provider](ai-provider.md))                               |
| The same, for lessons in short            | An admin turned on explanations, and a learner asks for one ([what is sent](ai-provider.md#explain-a-lesson-to-a-learner)) |
| OpenAI, for course pictures               | An admin saved an OpenAI key, and an author presses **Make a picture** or an admin turned on pictures for new courses      |
| The company's own website                 | An admin asks for the brand of that address; its pages, style sheets and pictures are read once, and nothing is saved      |
| Creatium                                  | An admin saved a key for it, and checks it or an author asks for a course ([Creatium](creatium.md))                        |
| The company's own BigBlueButton server    | An admin saved its secret, and checks it or someone joins a classroom session ([Online meetings](online-meetings.md))      |
