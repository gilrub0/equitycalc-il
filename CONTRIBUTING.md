# Contributing to EquityCalc IL

Thank you for contributing! Direct pushes to `main` are restricted to the repository owner (`@gilrub0`). All other contributions must follow this workflow:

1. **Open an Issue**
   Create an issue describing the bug, feature, or improvement and note its issue ID (for example, `#12`).

2. **Create a Branch Containing the Issue ID**
   Branch off `main` using a name that includes the issue number, such as:
   - `feat/12-short-description`
   - `fix/issue-12-short-description`
   - `12-short-description`

   A GitHub Actions check (`verify-issue-branch`) automatically verifies that the branch contains a valid issue ID in this repository.

3. **Open a Pull Request**
   Target `main`, reference the issue (e.g. `Closes #12`), and wait for:
   - The `verify-issue-branch` check to pass.
   - Review and approval from `@gilrub0` (Code Owner) before merging.
