# Your first hour

From an empty LMS to a course your team can take. Each step says what you will see, so you know it
worked. You can stop after any step and carry on later.

- [Before you start](#before-you-start)
- [1. Get an LMS](#1-get-an-lms)
- [2. Finish the setup](#2-finish-the-setup)
- [3. Make a course](#3-make-a-course)
- [4. Invite people](#4-invite-people)
- [5. Give them the course](#5-give-them-the-course)
- [6. Take it as a learner](#6-take-it-as-a-learner)
- [7. See how it is going](#7-see-how-it-is-going)
- [Where to go next](#where-to-go-next)
- [When something is not as you expect](#when-something-is-not-as-you-expect)

## Before you start

It helps to have these ready. None of them is required.

- Your logo, as a picture file
- One video, page or PDF for the first course
- The email addresses of two or three people who can try it with you

## 1. Get an LMS

Choose one way.

| You want                   | Do this                                                                                                                      |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| To start right away        | [Sign up](https://lms.creatium.com/sign-up). There is nothing to install                                                     |
| To try it on your own host | Use the [Render](https://lms.creatium.com/docs/render) or [Google Cloud](https://lms.creatium.com/docs/google-cloud) button  |
| To run it for good         | Follow [Your own server](https://lms.creatium.com/docs/own-server) or [Kubernetes](https://lms.creatium.com/docs/kubernetes) |

**When you sign up,** you give your email address and enter the code we send you. A password is
optional: a code by email always works.

**When you install it,** the first admin is made at the end of the install.
[After the install](https://lms.creatium.com/docs/after-install) says how for each host. On Render and
Railway, create that account right away: until then, anyone who finds the address can.

**You know it worked when** you see the setup, or the admin area with **Courses**, **People** and
**Analytics** in the menu.

## 2. Finish the setup

The setup takes you through a few steps. You can skip any of them and come back later.

| Step        | What you do                                  | Where you change it later |
| ----------- | -------------------------------------------- | ------------------------- |
| **Brand**   | Add your name, logo and color                | **Brand**                 |
| **Content** | Take a sample course, or start your own      | **Courses**               |
| **Email**   | Add the mail account that sends your invites | **Settings**              |
| **People**  | Invite the first people                      | **People**                |

**Email** is left out when it is already set up on the server, as it is on ours.

**You know it worked when** your logo is at the top of the admin area.

## 3. Make a course

Open **Courses** and choose **New course**. It takes three steps.

1. **Details.** Give the course a name. A description, goals and a picture can wait.
2. **Content.** A course has modules, and a module has lessons. Choose **Add lesson**, then pick what
   you are adding.
3. **Review and publish.** Look at it the way learners will, then choose **Publish**.

### Which lesson should I pick?

| You have                                   | Pick                    | It is done when                                        |
| ------------------------------------------ | ----------------------- | ------------------------------------------------------ |
| Something to explain in words and pictures | **Page**                | The learner says they are done                         |
| A video on YouTube, Vimeo or another page  | **Video**               | The learner says they are done                         |
| The address of a video file                | **Video**               | Enough of it was watched. 90% unless you change it     |
| A web page or a PDF                        | **Web page or PDF**     | The learner says they are done                         |
| A course made in another tool              | **SCORM or cmi5**       | The course itself reports it                           |
| An AI coach or a roleplay                  | **Coach**, **Roleplay** | The learner says they are done, or the tool reports it |
| A test in another tool                     | **Assessment**          | The learner says they are done, or the tool reports it |

### Tips for a good first course

- Keep it short. Three to five lessons are enough to try everything.
- Put one thing to **do** after each thing to read or watch, such as a roleplay.
- Save anything you will use again in the **Library**. You can then add it to the next course from there.
- A draft is safe. Nobody sees it until you publish.

**You know it worked when** the course says **Published** in the list.

## 4. Invite people

Open **People**, choose **Invite people**, paste the addresses and send. Commas or new lines both work.

- **With email set up,** everyone gets an invite.
- **Without it,** you get a link for each person to send yourself. The links show only once.
- **For a long list,** use **Import CSV**. It takes up to 20,000 people, and shows what it found
  before anything is saved.

Most people are learners. Give another role only to those who should do more:

| Role        | For someone who                         |
| ----------- | --------------------------------------- |
| **Creator** | Makes courses                           |
| **Manager** | Follows the progress of people or teams |
| **Admin**   | Runs the whole LMS                      |

**You know it worked when** the people are in the list.

## 5. Give them the course

Open the course and choose how people get it.

| Way               | Good for                                                             |
| ----------------- | -------------------------------------------------------------------- |
| **Enroll people** | A few people you pick by name                                        |
| **Assign**        | A team, a group or everyone. Whoever joins later gets the course too |

For many people and courses at once, use [a spreadsheet](assign-from-a-spreadsheet.md).

You can add a due date. It is a day, or a number of days after each person gets the course. See
[due dates](course-due-dates.md) for the exact rules.

**You know it worked when** the people are listed on the course's page.

## 6. Take it as a learner

Open the web address without `/admin`. You see what your learners see: the course to continue, the
other courses and the progress.

1. Open the course and start the first lesson.
2. Leave in the middle, then come back. Your place is kept.
3. Try it on a phone too.

**You know it worked when** the progress on the home page moves after a lesson.

## 7. See how it is going

Open **Analytics** in the admin area. It shows how many people enrolled and finished, by day, by team
and by course. Open a course to see each person. **Export** saves it all as a CSV file.

Numbers can be up to a minute old. [What each number means](analytics.md#what-the-numbers-mean) has the
exact rules.

## Where to go next

| You want to                                | Read                                                                 |
| ------------------------------------------ | -------------------------------------------------------------------- |
| Let people sign in with their work account | [Google, Microsoft or Okta](https://lms.creatium.com/docs/sign-in)   |
| Add and remove people from your directory  | [Account sync](https://lms.creatium.com/docs/account-sync)           |
| Make every page look like your company     | [Name, logo and coach](https://lms.creatium.com/docs/brand)          |
| Bring courses from another LMS             | [Videos and packages](https://lms.creatium.com/docs/videos-packages) |
| Never lose anything                        | [Backups](https://lms.creatium.com/docs/backups)                     |
| See every guide                            | [All guides](README.md)                                              |

## When something is not as you expect

| You see                              | Usually it means                                                                         |
| ------------------------------------ | ---------------------------------------------------------------------------------------- |
| A learner has no courses             | Nothing is assigned to them, or the course is still a draft                              |
| "You are not on the list yet"        | That email address isn't in **People**. Add it                                           |
| Invites do not arrive                | [Email](https://lms.creatium.com/docs/email) isn't set up. Send the links yourself       |
| No **SCORM or cmi5** to pick         | Packages need [an address of their own](deploy.md#scorm-and-cmi5-courses) on your domain |
| A video link opens but is never done | A page of a video site can't tell us. The learner marks it done                          |

More in [Troubleshooting](https://lms.creatium.com/docs/troubleshooting). Still stuck?
[Tell us](https://github.com/creatium-ai/creatium-lms/issues/new/choose).
