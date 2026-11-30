# CLAUDE.md

@AGENTS.md

<!-- BEGIN:ai-repo-kit -->
## Claude Code specifics (ai-repo-kit)

- `AGENTS.md` is the rulebook; follow its loop and definition of done.
- A **Stop hook** (`.claude/hooks/verify.sh`) runs `scripts/check.sh --fast` whenever you end a turn with uncommitted changes. If it blocks you, fix the cause. Do not edit or disable the hook, `.claude/settings.json`, `scripts/check.sh` or `.checkrc` to get past it. If a failure is pre-existing and unrelated, tell the user plainly.
- Before saying a feature is done, run `scripts/check.sh --full` and paste the summary block into your reply.
- `/repo-audit` runs the full audit: maps the project (`scripts/project-map.sh`), runs the gate and public-readiness, reviews every source file against the standards for its layer, traces the critical flows end to end, measures what it can, and writes `reports/audit-<date>.md`.
- `/repo-fix` works through the audit's `reports/findings-<date>.md` one finding at a time: failing test, smallest fix, gate, one commit, tick the item.
- For a larger change, also run `/code-review` on the diff, and `/security-review` when it touches auth, input handling, file access, payments, secrets, database policies or AI tool use.
- Before a release, do the `docs/standards/BREAK_IT.md` pass against a local or staging environment only.
- Keep personal, machine-only notes in `CLAUDE.local.md` (gitignored), never in this file.
<!-- END:ai-repo-kit -->
