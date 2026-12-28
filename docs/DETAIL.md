# Task board

Open **Task board** in the sidebar to see plans, to-dos and progress across projects.

- **Today**: overdue, due today, in progress, the next 7 days and items to review.
- **Plans**: progress and next step of each plan, grouped by week.
- **Board**: columns by status. Moving a card changes its status only; it starts no AI work.
- **Item details**: tick steps, copy text, change status or date, add notes.
- **Hand to AI**: opens a new session in the project with a prepared prompt. You send it.

Data is stored as Gitea issues, the same ones the `project-tasks` skill reads and writes. When Gitea is unreachable the page shows the last data and disables editing.
