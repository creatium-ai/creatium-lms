# Fields for people

For admins. The LMS keeps a person's name, email, team and role. A company can add up to 20 fields of
its own, such as an employee number, a cost center or a start date.

## Make a field

Go to **Settings**, then **Fields for people**, then **Add a field**. Choose what it holds. That can't
be changed later.

| What it holds | Good for                                                                     |
| ------------- | ---------------------------------------------------------------------------- |
| Text          | Words and codes. An employee number too: as a number, 00123 would become 123 |
| Number        | What is counted or measured, such as weekly hours                            |
| Date          | A day, such as a start date                                                  |
| List          | One of up to 200 choices, such as an office. You can paste a list with many  |

- **No two people can have the same one** is for text, such as an employee number. Capital letters and
  extra spaces make no difference: `E-101` and `e-101` are the same. You can turn this off later, but not
  on again.
- **Managers and auditors see it** is off at first. They see the fields you open, and can't change them.
- What the LMS keeps itself, such as a job title, can't be the name of a field.

The menu of a field changes it, moves it up or down, or deletes it. A person's page shows the fields in
the same order.

## Fill it in

Open a person, then **Edit details**. The fields are saved together with the name. An empty one is fine:
no field has to be filled in.

If another admin changed the same field while you had the page open, you see both, and nothing is saved
until you decide.

For many people at once, import a CSV file. A column with the name of a field fills it.

## Who sees what

| Who                              | Sees                                            | Changes |
| -------------------------------- | ----------------------------------------------- | ------- |
| Admins                           | Every field                                     | Yes     |
| Managers and auditors            | The fields you opened, for people they may see  | No      |
| The person                       | Every field, in the file of their own data only | No      |
| Assistants, coaches, other tools | Nothing                                         | No      |

## Change a choice, or delete

- A new name for a choice is shown for everybody who has it.
- Before you delete a field, or a choice that people have, the page says how many people have it. If those
  are other people by the time you confirm, it asks again.
- What people had in it is deleted too, and can't be brought back. The [audit log](audit-log.md) says who
  deleted it and how many people had something in it, not what it was.
