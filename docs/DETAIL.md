# To-do

Open **To-do** in the sidebar. The first visit walks you through connecting Gitea (or Forgejo), picking a private repository as the inbox, and choosing projects.

- **Today**: overdue, due today, in progress and to review. Tick the circle to finish; you can undo.
- **Inbox / projects**: to-dos per project. Undated ones appear under **All**.
- **Upcoming, Ideas, Completed, Plans**: by date, undecided items, by completion time, and by milestone.
- **Board**: columns by status. Moving a card changes its status only; it starts no AI work.
- **Details**: edit title, description, date and priority; tick steps, copy text, add notes, hand to AI.
- **Repeat**: add a date, then pick daily, weekly, monthly, yearly, or several weekdays or month days. Finishing moves the date to the next occurrence and unticks the steps (undoable); **More → Skip this time** moves on without finishing, **Won’t do** ends the series. Missed occurrences do not pile up. Ask the AI for intervals such as every 3 months. For “twice a week, any day”, repeat weekly and use two steps.
- **Reminders**: to-dos with a date can have a time; a system notification opens the to-do. Desktop app only. Closing the window keeps reminders; quitting DSH stops them, and those missed in the last 24 hours are shown on the next start.
- **Attachments**: pick, drop or paste files in the details, up to 50 MB each; allowed types come from Gitea (HEIC is not one of them).
- **Details width**: grows with the window; drag its left edge to resize, double-click to reset, and the width is remembered. In narrow windows details float over the list and cannot be resized.
- **Select**: change date, priority or status, or finish, for several items at once.
- Shortcuts: `N` new, `/` search, arrows to move, `Esc` to close.

In any session, ask the AI to add, finish or reschedule a to-do; it works on the same data.

Data is Gitea issues and milestones. When the server is unreachable the page shows the last data and disables editing. Change servers, projects and time zone in **Settings**; tokens are kept only in the DSH credential store.
