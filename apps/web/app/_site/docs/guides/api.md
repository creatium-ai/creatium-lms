# API

Everything the admin pages do goes through one API, and you can use it too.

## Get the description

Your install describes its own API as an OpenAPI 3.1 file. Any signed-in person can get it.

```bash
curl -H "Authorization: Bearer $TOKEN" https://lms.example.org/openapi.json
```

Open the file in any OpenAPI viewer. It lists every address, what it needs and what it answers.

## Some places to start

| Address                     | What it gives                           |
| --------------------------- | --------------------------------------- |
| `GET /me`                   | Who you are and what you may do         |
| `GET /me/courses`           | Your courses                            |
| `GET /progress/summary`     | The numbers behind Analytics            |
| `PATCH /library-items/{id}` | Changes a library item                  |
| `GET /ready`                | Whether the LMS is up. Needs no sign-in |

## Access

The API follows the same [roles](roles.md) as the admin pages. A token can do what its person can do, and nothing more. Keep tokens out of code and chats.
