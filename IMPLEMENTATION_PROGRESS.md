# FacilityFix Implementation Progress

## Current position

**Phase 0 — repository verification and baseline audit.**

## Repository state

- Repository: `NicholasAbri/FacilityFix`
- Base branch: `main`
- Audited base commit: `55ed73805040337acaf1f7e03c23f8fc561aad5f`
- Commit message: `Fix Vercel SPA routing`
- Development branch: `facilityfix-development` (created from the audited `main` commit)
- The three implementation documents are being added on this development branch.
- No feature code has been changed as part of Phase 0.

## Completed source-audit observations

- Confirmed project layout: `client/` React/Vite frontend and `server/` Express/Mongoose backend.
- Confirmed central frontend API configuration at `client/src/config/api.js`.
- Confirmed Vercel SPA rewrite file at `client/vercel.json`.
- Confirmed the `User` schema currently has `name`, `email`, `passwordHash`, `role` and `isActive`; it has no username or profile-picture fields.
- Confirmed login issues JWTs with an 8-hour expiry.
- Confirmed `GET /api/auth/me` exists; the inspected auth router has no logout/revocation endpoint.
- Confirmed frontend session is stored in `sessionStorage`; current `handleLogout` removes local keys and resets UI state only.
- Confirmed manager can assign/reassign tickets and repairer can acknowledge an assignment.
- Confirmed the existing ticket status-management endpoint is manager-only. The backend enforces sequential statuses and requires a repairer assignment before progressing.
- Confirmed the manager ticket page and repairer job page periodically refresh data. Page components also perform initial fetches on mount.
- Confirmed the reporter access-request UI inspected is the manager review queue; a reporter-facing status page was not found in the inspected route structure.
- Confirmed frontend scripts include `build` and `lint`. Backend `test` script is a placeholder that exits with an error.
- Identified that root `README.md` is stale: it describes several capabilities as unfinished even though the current code includes manager assignment, status controls, repairer assignment acknowledgement, ticket photo handling and deployment configuration.

## Files inspected

- `README.md`
- `client/package.json`
- `client/src/App.jsx`
- `client/src/config/api.js`
- `client/src/pages/ManagerPage.jsx`
- `client/src/pages/RepairerPage.jsx`
- `client/src/pages/TicketsPage.jsx`
- `client/src/pages/ReporterAccessRequests.jsx`
- `client/vercel.json`
- `server/package.json`
- `server/server.js`
- `server/models/User.js`
- `server/middleware/auth.js`
- `server/routes/auth.js`
- `server/routes/tickets.js`

## Tests and limitations

- No frontend build, lint or backend test command has been executed in this audit. Source was inspected through the connected GitHub integration, not a runnable local checkout.
- Backend automated test script is currently a placeholder (`Error: no test specified`).
- Production runtime/database behaviour has not been re-tested during this audit.
- Source inspection is not end-to-end verification.

## Exact next actions

1. Verify all three implementation documents exist on `facilityfix-development`.
2. Establish a local runnable baseline: install dependencies, run frontend lint/build, start backend with local environment variables and smoke-test login/main workflows without destructive production-data tests.
3. Update the root README only after fuller feature verification, distinguishing implemented, partially implemented and planned features.
4. Begin Phase 1 with ticket-card readability only after the baseline is established and reviewed.

## Current status

Phase 0 source inspection: **complete**.  
Local execution and baseline tests: **pending**.  
Phase 0 documentation branch integration: **in progress**.
