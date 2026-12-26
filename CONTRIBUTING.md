# Contributing to EquityCalc IL

Thank you for contributing! Direct pushes to `main` are restricted to the repository owner (`@gilrub0`). All other contributions must follow this workflow:

1. **Open an Issue**
   Create an issue describing the bug, feature, or improvement and note its issue ID (for example, `#12`).

2. **Create a Branch Containing the Issue ID (`GH-<id>`)**
   Branch off `main` using a name that includes the issue ID in `GH-<number>` format, such as:
   - `feature/GH-12` or `feature/GH-12-short-description`
   - `bugfix/GH-12` or `bugfix/GH-12-short-description`
   - `GH-12`

   Branches without the `GH-` prefix (e.g. `bug-12`) are rejected automatically by the `verify-issue-branch` GitHub Actions check, which also confirms the issue exists in this repository.

3. **Open a Pull Request**
   Target `main`, reference the issue (e.g. `Closes #12`), and wait for:
   - The `verify-issue-branch` check to pass.
   - Review and approval from `@gilrub0` (Code Owner) before merging.
