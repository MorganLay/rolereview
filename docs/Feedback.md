# Feedback

Notes from using the live site. Add new ones under **Open**. One note per entry. Shipped notes are removed after they become tasks in `docs/06-ROADMAP.md`.

## Open

**Screen:** Admin, and the tailoring checks on the experiment branches.
**What I did:** Moved the current app onto main so the live snapshot matches this work. Admin is still the placeholder. The tailoring benchmark, the write-then-verify waves, and the acceptance checks are on `bench/write-verify` and `feat/job-questions`.
**What felt wrong:** I have not gone back through the admin dashboard or those tailoring tests. I want that review later. When this becomes a task, admin is still Phase 20. The tailoring boxes were rescoped on 2026-12-04 (D-38): the writer is the live tailor, and the remaining boxes are the writer gaps in `docs/12-TAILORING-ACCEPTANCE.md`.

**Screen:** Jobs. No search page exists yet. The board is the tracker.
**What I did:** Asked for a jobs board page that searches Indeed and other job boards for roles that fit the person.
**What felt wrong:** Nothing in 1.0, 1.1, or 1.2 searches job boards. `/jobs` tracks applications already saved. Indeed’s public job-search API is closed, and posting URLs stay stored and unfetched (D-11). Auto-apply stays out of scope (D-25). I want a separate Find page that searches licensed boards, ranks a listing against the library without calling it a match score, and saves a chosen listing as a normal job. When this becomes a task, decide the launch country, whether search is free with a daily cap, and that a short snippet still requires a paste. Adzuna is the first board to check, and a commercial licence and their mark on each card are part of that decision. Job Bank has no public search API.

**Screen:** Job, Documents, Tailored resumes.
**What I did:** On a job’s Documents tab, the only way to add a resume is Tailor resume.
**What felt wrong:** I should also be able to upload a new tailored resume if I made one offsite. That might be too much. Keep the file as the resume that was sent, without a match score, source lines, or the editor. When this becomes a task, decide whether the file is stored or only named. Uploaded resume files are not stored today (D-08). Do not count it as a RoleRefine tailored resume in Insights.

**Screen:** Library, after a rewrite is accepted or rejected.
**What I did:** Accepted or skipped a grounded rewrite.
**What felt wrong:** Nothing learns from that choice yet. I want that later. It is not a task.

**Screen:** Jobs, across the search. No screen for this exists yet.
**What I did:** Asked whether the plan includes reading Gmail, or whatever email is linked, for updates on the jobs and updating those jobs, like a full assistant.
**What felt wrong:** Nothing in 1.0, 1.1, or 1.2 reads an inbox. Email in 1.1 is mail RoleRefine sends (reminders, a weekly summary, a renewal heads-up, an offer note, a quota-reached note). The timeline can record an email I log myself. I want a linked mailbox, Gmail first, watched for recruiter and employer mail, matched to a job, and the job updated from it. When this becomes a task, decide whether a detected update is applied or shown for confirmation first. Status only moves through the pipeline, and a wrong match should not move a job on its own. This is inbound tracking. Auto-apply stays out of scope.

**Screen:** Dashboard, Getting started, before any library or job exists.
**What I did:** Landed on the dashboard and hovered a to-do row.
**What felt wrong:** The checklist is quiet. Four thin rows and a second list repeat the same steps, and nothing reads as the one next action. On hover, the line under the number and the line under the words are not straight.

Copy this for each note:

**Screen:**
**What I did:**
**What felt wrong:**
