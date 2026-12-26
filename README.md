# EquityCalc IL

Offline-first, installable Progressive Web App (PWA) for calculating and tracking **Israeli RSU (Section 102)** and **ESPP** equity under 2026 Israeli tax law. All portfolio data is stored locally on your device (`localStorage`) with JSON/CSV export and import.

**Live PWA:** https://gilrub0.github.io/equitycalc-il/

## Features

- **RSU (Section 102):** Capital gains / ordinary / non-102 tracks, vesting schedules anchored to grant date (with optional separate vesting start date and already-sold shares tracking), 24-month holding progress, and live ticker + 30-day average lookup.
- **ESPP:** Track lots by units bought, purchase price, FMV, and purchase date; split benefit tax between already deducted from salary vs. due at sale; view value, estimated tax breakdown, and net profit.
- **Sale Simulator:** Select multiple grants and allocate shares per grant with progressive 2026 Israeli tax math (income tax, Bituach Leumi & health tax ceiling, Mas Yesef, and optional `$25` withdrawal fee).
- **Bilingual & Themed:** English (`LTR`) and Hebrew (`RTL`), System / Light / Dark themes, `₪ ILS` / `$ USD` display toggle with live FX rate + override.

## Local Development

```bash
npm install
npm run dev      # Start local dev server
npm run build    # Type-check and build production PWA bundle
TZ=Asia/Jerusalem npx vitest run  # Run tax & vesting unit tests
```

## Contributing

Direct pushes to `main` are restricted to the repository owner (`@gilrub0`). All other contributions must follow this workflow (see [CONTRIBUTING.md](CONTRIBUTING.md) for details):

1. **Open an issue** describing the bug, feature, or improvement and note its ID (e.g. `#123`).
2. **Create a branch using `GH-<id>` format** off `main`:
   - Accepted: `feature/GH-123`, `bugfix/GH-123`, `feature/GH-123-short-description`, `GH-123`
   - Rejected: `bug-123`, `fix/123`, `feat/issue-123`, `feature/gh-123`
3. **Open a Pull Request** targeting `main` and link the issue (e.g. `Closes #123`).
4. **Wait for checks and approval:**
   - The `verify-issue-branch` GitHub Actions check must pass (verifies both the `GH-<id>` format and that the issue exists in this repository).
   - `@gilrub0` (Code Owner) must approve the PR before it can be merged.
