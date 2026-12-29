# SCORM packages

Add the ZIP to a module to create one lesson for each visible learning object (SCO).
Check the notes when the upload finishes. The module editor keeps the note for each lesson.
If the package needs a rule this LMS cannot follow, the note names the lesson and explains
why. That rule leaves the lesson open. Other rules still apply.

## Finish this first

SCORM 1.2 packages can include `adlcp:prerequisites` with `type="aicc_script"`.
The LMS checks these when a learner first opens a lesson. The course's own option to open
lessons in order also applies. If every unfinished lesson is waiting and none is in progress, the LMS lifts the course order for lessons whose package conditions are met. The course order skips a lesson that has closed for good. A package exclusion still applies.
Once a learner starts a lesson, it stays available even if a status changes. During a review, the last settled result of a completed lesson still counts.

| What the package asks for                                                                                                           | What happens                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `A`                                                                                                                                 | Pass or complete A. A failed attempt can count toward course completion without meeting this rule.                                                                                                                                                     |
| `A & B`, `A \| B`                                                                                                                   | Finish both, or finish either. AND binds more tightly than OR. Parentheses group conditions.                                                                                                                                                           |
| `~A`                                                                                                                                | A must have neither passed nor completed. This can close a lesson the learner has yet to start.                                                                                                                                                        |
| `A="passed"`, `A<>"failed"`                                                                                                         | Match or exclude the saved status. The six values are passed (p), completed (c), browsed (b), failed (f), not attempted (n), and incomplete (i). Use quotes.                                                                                           |
| `{A,B,C}`, `2*{A,B,C}`                                                                                                              | Finish all three, or at least two of them. Each member counts once.                                                                                                                                                                                    |
| A folder identifier                                                                                                                 | Finish all lessons under that folder in the original package. The folder counts as one member in a set.                                                                                                                                                |
| A rule on a folder, a status comparison with a folder, or another script type                                                       | Unsupported. A folder has no attempt or status of its own.                                                                                                                                                                                             |
| A missing or omitted hidden lesson, a self-reference, a cycle, a repeated set member, malformed syntax, or contradictory conditions | Unsupported. The LMS skips the affected rule.                                                                                                                                                                                                          |
| An oversized or overly complex rule                                                                                                 | Unsupported. Limits include 2,048 characters, 24 nesting levels, 512 expanded references per rule, and a bounded search for a possible combination of statuses. A package has a total budget of 65,536 rule characters and 16,384 expanded references. |
| SCORM 2004 sequencing                                                                                                               | Unchanged. The SCORM 1.2 rules do not apply.                                                                                                                                                                                                           |

A lesson that has closed for good still counts toward the course. A learner who cannot open it, such
as an extra lesson only for those who failed a test, does not complete the course by finishing the
others. Someone who manages the course can mark it complete for them.

Names in a rule are manifest item identifiers. They refer only to lessons from that upload in
that course. Moving or renaming a lesson keeps its identity. Removing it or replacing its
package waives its contribution to the old rules. A replacement follows its own manifest.
Uploading the same ZIP again creates a separate group.

Copies and server moves keep the rules. Course files with these rules use format version 5.
Import checks the manifest again. Packages uploaded before this feature keep their previous
behavior, including when brought in from an older course file.

See [SCORM 1.2 Content Aggregation Model, section 2.3.5.3.1.2.4](https://xml.coverpages.org/SCORM-12-CAM.pdf#page=119).
