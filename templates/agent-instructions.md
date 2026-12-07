<!-- Paste into each agent's instruction file (CLAUDE.md, AGENTS.md, GEMINI.md ...).
     Replace <VAULT> with your vault path and <AGENT> with the agent's name.
     If you renamed the areas in memory-kit.config.json, rename 09_Inbox / 10_Worklog / 11_Shared here too. -->
## Shared memory vault

- The shared memory is the Markdown vault at `<VAULT>`. Your own built-in memory is not the reference.
- Before work: read `<VAULT>/00_Home/Home.md`, the project page, and inbox notes addressed to you
  (`to: <AGENT>` with `status: new`, in any `09_Inbox/*` folder). For "what did we decide about X",
  run `vault-search "X"` and open the notes it returns; cite their paths.
- After meaningful work: append an entry to `<VAULT>/10_Worklog/<AGENT>/YYYY-MM-DD.md`
  (template `_System/Templates/worklog.md`), including the line `- session · model · effort: ...`.
- Facts, decisions, lessons, corrections, handoffs: a new note in `<VAULT>/09_Inbox/<AGENT>/`
  named `YYYY-MM-DD HHmm title.md` (template `_System/Templates/inbox-note.md`), `status: new`.
- Write only in your own `09_Inbox/<AGENT>` and `10_Worklog/<AGENT>` folders and in `11_Shared`.
  Never edit generated folders or another agent's note body.
- Read times from a clock right before writing (bash: `date "+%F %H:%M"`, PowerShell: `Get-Date -Format "yyyy-MM-dd HH:mm"`). Never guess.
- When the user corrects you: fix it now, then write a `kind: correction` note with `corrects: "[[wrong note]]"`.
- Work you built is reviewed by an agent on a model from a different vendor before you call it done.
- Never write passwords, tokens, API keys or one-time codes anywhere in the vault.
- Check your notes: `vault-lint` (read-only).
