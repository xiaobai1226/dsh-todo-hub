# To-do

Open **To-do** in the sidebar. The first visit walks you through connecting Gitea (or Forgejo) or GitHub, picking a private repository as the inbox, and choosing projects. You can use several sources at once; add them under **Settings → Connections**.

Numbers in the page’s left column count what is still open in each entry: **Today** counts overdue and due today, **Follow-ups** counts those not stopped, and **Completed** has none. An orange dot on **Follow-ups** means something changed, expired without an outcome, or could not be checked.

- **Today**: overdue, due today, in progress and to review. Tick the circle to finish; you can undo. With the daily brief on, it appears at the top.
- **Follow-ups**: everything waiting on an outside result, grouped by changed, check failed, nothing new and so on. You can check right away.
- **Inbox / projects**: to-dos per project. Undated ones appear under **All**.
- **Upcoming, Ideas, Completed, Plans**: by date, undecided items, by completion time, and by milestone.
- **Board**: columns by status. Moving a card changes its status only; it starts no AI work.
- **Details**: edit title, description, date and priority; tick steps, copy text, add notes, hand to AI.
- **Repeat**: add a date, then pick daily, weekly, monthly, yearly, or several weekdays or month days. Finishing moves the date to the next occurrence and unticks the steps (undoable); **More → Skip this time** moves on without finishing, **Won’t do** ends the series. Missed occurrences do not pile up. Ask the AI for intervals such as every 3 months. For “twice a week, any day”, repeat weekly and use two steps.
- **Reminders**: to-dos with a date can have a time; a system notification opens the to-do. Desktop app only. Closing the window keeps reminders; quitting DSH stops them, and those missed in the last 24 hours are shown on the next start.
- **Follow-up**: for reviews, appeals or tickets where you wait for someone else, choose how often to check, and add a “## Follow-up” section saying where to look and what counts as a change. No change is only recorded; a change adds a note and notifies you. Three failed checks in a row, or reaching the end date without an outcome, also notify you. Ask the AI to set an end date or other intervals.
- **Daily check**: turn it on under **Settings → Done daily** to have the AI check every follow-up once a day. It only looks and records, and never submits or replies for you. What it can check depends on the tools you have installed.
- **Daily brief**: turned on in the same place. The AI picks up to three things for today (why, first step, text to copy), suggests date changes and lists routines, plus a weekly review on Sundays. It only writes the brief; you decide what to move or finish. It needs an inbox: the brief lives there in one closed issue named 每日简报, overwritten daily, with one comment per weekly review. Other computers using the same inbox repository can read it, so turn generation on on one only.
- Both use some tokens on each run, and nothing runs while DSH is closed. Results show in To-do; the sessions are only for troubleshooting. Tasks start in the default workspace; change the workspace in automation tasks, and the model in the corresponding session.
- **Attachments**: pick, drop or paste files in the details, up to 50 MB each; allowed types come from Gitea (HEIC is not one of them). Only available for to-dos on Gitea.
- **Details width**: grows with the window; drag its left edge to resize, double-click to reset, and the width is remembered. In narrow windows details float over the list and cannot be resized.
- **Select**: change date, priority or status, or finish, for several items at once.
- Shortcuts: `N` new, `/` search, arrows to move, `Esc` to close.

In any session, ask the AI to add, finish or reschedule a to-do; it works on the same data.

When something will take several days or needs you personally, the AI asks whether to add it as a to-do and only creates it if you agree. To turn this off, tell it not to ask in your own global instructions.

When you ask the AI to record, build or accept something, it writes the to-do straight away without asking again. This covers to-dos only, not pushing, merging or releasing. To confirm every write, say so in your own global instructions.

The plugin ships a `todo-hub` skill. When you ask the AI to work on #12, say it passed, or turn feedback into requests, it follows one workflow: finished work goes to review and is only closed once you accept it. In a folder linked to a project you do not need to name the project.

Data is issues and milestones on Gitea or GitHub. GitHub issues have no due date, so the date is kept in a hidden marker in the description and is not visible on github.com. When the server is unreachable the page shows the last data and disables editing. Change servers, projects and time zone in **Settings**; tokens are kept only in the DSH credential store.
