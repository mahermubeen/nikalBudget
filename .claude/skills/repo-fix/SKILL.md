---
name: repo-fix
description: Fix the findings from /repo-audit one at a time, in order, each with a failing test first, the smallest fix, the gate and its own commit, ticking the findings list as it goes. Use when the user asks to fix the audit findings, fix everything the audit found, work through the findings list, or continue fixing.
---

# Repo fix

Work through `reports/findings-*.md` (the newest, unless the user names one) **one finding at a time**. Each fix is small, tested, verified and committed on its own, so any of them can be reviewed or reverted alone.

## Before the first fix
1. Read the findings file and the audit report it belongs to. If the code changed since the audit (`git log <audit sha>..HEAD`), re-check each finding before fixing it.
2. Work on a branch, never the default branch: `git switch -c fix/audit-YYYY-MM-DD` (or the branch the user names).
3. Run `scripts/check.sh` once to know the starting state. Pre-existing failures are not yours to hide; tell the user.
4. Collect every item marked `needs decision` and ask the user about them together, up front. Skip them until answered.

## For each finding, in order
1. **Re-read** the code at the location, its callers and what it calls. Confirm the finding is real. If it isn't, mark it `- [x] F-0NN ... | not a bug: <why>` and move on.
2. **Test first** (`TESTING.md`): write a test that fails because of this bug (unit, integration with the real DB if the repo has that setup, or a component test). Run it and see it fail for the right reason. For pure refactors and performance items, write or point to the test that proves behaviour didn't change, and record a before-number for performance.
3. **Smallest fix** that makes the test pass, following `AGENTS.md`, the project's own rules and the standards for that layer. No unrelated changes; if you notice another problem, add it to the end of the findings file as a new `F-` item.
4. **Verify:** the new test passes; `scripts/check.sh` passes; for performance items, measure again and record before → after.
5. **Self-review** the diff against `docs/standards/REVIEW.md`.
6. **Commit** that one finding: `fix: ...` / `perf: ...` / `refactor: ...` / `security: ...` / `test: ...`, with the finding ID in the body (`Fixes audit finding F-0NN`). No AI attribution lines.
7. **Tick it** in the findings file: `- [x] F-0NN ... | fixed in <short sha>`, and continue with the next.

If a fix fails twice, or grows past roughly 5 files, stop: mark it `| blocked: <why>` and ask the user, then continue with the next finding.

## Always stop and ask before
- Database migrations on a shared, staging or production database (write the migration file; applying it follows the project's rules, e.g. by hand in the provider's console).
- Adding, removing or upgrading a dependency.
- A behaviour change users would notice (a different number shown, a removed feature, a stricter validation) that the finding didn't already state.
- Deleting data, changing auth/permissions models, or anything in "Never" in `AGENTS.md`.
- Pushing, opening a PR, merging or deploying.

## After the last finding (or when the user says stop)
1. `scripts/check.sh --full`; paste the summary.
2. Re-run the audit's checks on the touched files (`REVIEW_CHECKLIST.md`) and re-measure anything changed for performance.
3. Report: fixed (IDs + commits), skipped/blocked (IDs + reasons), decisions still needed, NOT CHECKED items, and the before → after numbers. Offer to push and open a PR; don't do it unasked.
