# FacilityFix Implementation Progress

## Current post-demo UX sequence — 14 December 2026

The current user-approved seven-phase post-demo UX roadmap is separate from the earlier technical-delivery phase history retained below. For the current redesign sequence, Phases 1–3 have been completed and the user has approved moving to Phase 4. **Phase 4 — Tickets and permissions is in progress** on `facilityfix-development`. Keep `main`, production data and deployed services untouched.

## Current position

**Current active roadmap phase: Phase 10 — final security/data-integrity verification and the approved ticket-decision/Inbox feature slice.** Phase 2 setup was completed in the isolated `facilityfix_local_development` database. Phase 3 location integration was confirmed locally by the user. Phase 4 profile previews, role-based API access and email privacy rules are implemented; the user reported 50 server tests passing, a successful 49-module frontend build and successful backend syntax checks. Manual confirmation of the profile modal remains outstanding. Phase 5 messaging, separate internal discussions, reassignment access rules, unread handling and Inbox preferences are now implemented on `facilityfix-development`; fresh local tests, build and browser verification are pending.


**Phase 1 — demonstration-safe improvements: complete and locally confirmed.**  
**Phase 2 — access experiences: implemented and locally confirmed.**  
**Phase 3 — ticket workflow and server-enforced logout: implemented and locally confirmed.**  
**Profile workflows: implemented; the user has confirmed the main profile and photo-management interactions. Actual email delivery still requires Resend configuration.**  
**Inbox and Manager announcements: implemented; the user has confirmed announcement delivery, unread/read handling, and the key ticket notification workflows.**  
**Settings and appearance themes: implemented; core theme and Manager toast interactions have been locally exercised. Full role-by-role visual review remains.**
**Supporting work — session-aware caching/navigation: implemented on the development branch; local build and browser verification are pending.**  
**Blueprint Phase 7 — Dark mode: Light/Dark/System modes are implemented, but account-level appearance syncing across devices remains outstanding.**  
**Blueprint Phase 8 — Email notifications: implemented on `facilityfix-development`; local Node tests and real Resend delivery checks remain pending.**

The current work remains on `facilityfix-development`. The production `main` branch and deployed services have not been changed.

## Repository state

- Repository: `NicholasAbri/FacilityFix`
- Audited base branch: `main`
- Audited base commit: `55ed73805040337acaf1f7e03c23f8fc561aad5f` (`Fix Vercel SPA routing`)
- Development branch: `facilityfix-development`
- Frontend: React 19 / Vite 8 / React Router 7
- Backend: Node.js / Express 5 / Mongoose 9
- Database: MongoDB Atlas
- Ticket image storage: Cloudinary

## Phase 0 — repository verification and baseline audit

Completed:
- Inspected the current frontend, backend, authentication, access control, ticket flows and deployment configuration.
- Confirmed the project uses a React/Vite client and Express/Mongoose API.
- Confirmed the existing reporter access request is stored separately from User accounts and manager approval creates the Reporter account.
- Confirmed repairer registration depends on a manager-created authorisation record.
- Recorded the existing logout limitation, missing reporter-facing request status experience, role-specific ticket workflow work and future profile/settings/caching requirements.
- Created and maintained the three implementation documents in the repository root.

Baseline checks previously run locally:
- Frontend production build passed before the latest ticket readability/zoom and access-status work.
- Backend JavaScript syntax check passed before the latest access-status work.
- Frontend lint reported five existing `react-hooks/set-state-in-effect` errors; the rule was not suppressed.
- Backend `npm test` remains a placeholder script and is not an actual test suite.

## Phase 1 — demonstration-safe improvements

Implemented on `facilityfix-development`:
- Improved ticket-card metadata hierarchy and readability across Manager, Reporter and Repairer pages.
- Added a shared ticket-photo preview component used by Manager ticket views, Reporter ticket lists, Repairer assigned jobs and Repairer work history.
- Added zoom from 50% to 300%, 25% increments, a percentage indicator and Reset.
- Added mouse/touch drag-to-pan while zoomed, with bounds so the photo cannot be dragged completely out of view.
- Preserved responsive behaviour and reset each newly opened photo to 100%.

**Local confirmation:** the user pulled these changes and confirmed that the ticket readability and image zoom/drag behaviour are working. The exact latest build output has not been independently captured in this record.

## Phase 2 — reporter access status experience

Implemented on `facilityfix-development`; local verification is pending.

- Added public route `/request-status` and page `client/src/pages/RequestStatusPage.jsx`.
- Added `POST /api/auth/reporter-request-status`.
- Status lookup requires the same email and password used for the request; an email address alone cannot reveal a request's status.
- Pending/rejected requests are checked against the password hash stored on the request.
- Once approved, the request hash is removed by the existing approval flow, so status lookup verifies the password against the Reporter account created during approval.
- Added the status endpoint to the existing registration rate limiter.
- Added links from the Reporter registration and login pages.
- After an ordinary Reporter access request, the success link leads to the status page. Existing immediate registration flows still lead to login.
- The existing manager review/approve/reject flow has not been redesigned.

### Phase 2 local test checklist

Use a separate test email/account and do not use production data:
1. Submit a Reporter request and check that the result is Pending.
2. Try the same email with a wrong password; it should show a generic verification error and no status.
3. Approve the request as Manager, then check status again; it should show Approved and offer Proceed to login.
4. Repeat with a separate request that the Manager rejects; it should show Rejected.
5. Confirm the Manager's existing access-request queue still loads and decisions still work.

## Known issues and limitations

- Frontend lint previously reported five `react-hooks/set-state-in-effect` errors. Review/refactor them deliberately; do not suppress the rule.
- Backend automated tests are established with Node's built-in test runner (`node --test`). The latest user-reported run passed all 33 tests; see the Phase 1 local test confirmation below.
- The user has confirmed the reporter status experience is working locally. The complete set of pending/approved/rejected outcomes and incorrect-password cases should still be checked with separate test records where not already covered.
- Do not deploy, merge or modify `main` as part of this checkpoint.

## Next actions

1. Pull the latest `facilityfix-development` branch.
2. Run `npm --prefix server test` and `npm --prefix client run build` from the repository root.
3. Complete the Manager facility setup in the isolated local environment, adding at least one floor and one space.
4. Verify registered-location ticket submission, the unlisted-location fallback, Manager review (both actions), and Reporter/Repairer/Manager location display. Do not use production data for these write tests.


## User verification update — reporter status

- User confirmed the reporter request-status feature is working locally after pulling the development branch.
- Continue to use test-only records for further access-flow checks.


## Phase 3 — ticket workflow and genuine logout

Implemented on `facilityfix-development`; do not treat as locally verified yet.

### Ticket status ownership

- Added repairer-only `PATCH /api/tickets/:id/status`.
- Backend checks that the signed-in user has the Repairer role, is the ticket's currently assigned repairer, and is requesting only the next permitted transition.
- Repairer transitions: `Submitted` → `In Progress` → `Work Completed`.
- Added Start Work and Mark Work Completed actions to the Repairer's active assigned-job cards.
- Restricted Manager's ticket status API to the final `Work Completed` → `Resolved` transition.
- Updated Manager ticket cards to show the Resolve action only for completed work and otherwise explain that the ticket is waiting for the repairer.
- Priority management remains manager-controlled and is still supported through the manager endpoint.

### Server-enforced logout

- Added `tokenVersion` to User with a default of zero.
- Login places the current token version in the JWT.
- Protected API requests reject tokens whose version no longer matches the User record.
- Added authenticated `POST /api/auth/logout` which increments the user's token version.
- Shared client sign-out invokes the server endpoint for Manager, Reporter and Repairer, then clears local storage/session state.
- If the server cannot confirm revocation, the client still clears its local session and displays a warning that the previous token may remain valid until expiry.
- This implementation invalidates all active tokens belonging to that user, rather than only the current browser session.

### Local verification checklist

Do not mutate existing production tickets or user accounts while database isolation remains unconfirmed. First run non-mutating checks:
1. Pull the branch and run `npm --prefix client run build`.
2. Run `node --check` against the changed backend JavaScript files.
3. Inspect the updated Repairer and Manager screens without using live status actions.

After a separate test database is confirmed, test:
1. Assigned repairer can move their own Submitted ticket to In Progress.
2. Assigned repairer can move their own In Progress ticket to Work Completed.
3. Repairer cannot update a ticket assigned to another person.
4. Repairer cannot skip a status or set Resolved.
5. Manager can resolve Work Completed tickets, but cannot set In Progress or Work Completed.
6. Reporter cannot use the repairer status endpoint.
7. After logout, the previously issued token is rejected by a protected endpoint for each role.
8. A fresh login issues a usable token again.


## Phase 2 verification — confirmed

- User confirmed the Reporter request-status page works locally.

## Phase 3 verification — confirmed

- User pulled `facilityfix-development`.
- `npm --prefix client run build` completed successfully.
- Backend `node --check` checks for the auth route, tickets route, auth middleware and User model completed with no syntax errors.
- User confirmed the Phase 3 workflow and logout behaviour is working locally.
- This verification update supersedes the earlier Phase 3 note that said local verification was pending.

## Phase 4A — Profile details and photo approvals

Implemented on `facilityfix-development`; local verification pending.

### Added

- User model fields: optional unique `username`, `profilePhotoUrl` and `profilePhotoPublicId`.
- Auth login and `/me` responses now include username, account status and active profile photo URL.
- Authenticated API under `/api/profile`:
  - `GET /` returns the signed-in user's profile and any pending photo request.
  - `PATCH /` validates and saves the user's own full name and username.
  - `POST /photo` directly updates a Manager's own photo, or creates a pending request for a Reporter/Repairer.
- Reporter and Repairer name changes synchronize their corresponding authorization record.
- New `ProfilePhotoRequest` model permits only one pending request per user.
- Manager-only endpoints list pending photo requests and approve/reject them.
- Approval replaces the active photo; rejection removes only the pending upload. The prior approved photo remains active until approval.
- Shared `/profile` page and navigation entry for all roles.
- Manager `/manager/profile-photo-requests` page and navigation entry.
- Workspace sidebar and top bar now display the active profile photo when one exists.

### Not yet implemented

- Email changes and verification are deliberately reserved for Phase 4B. No pending email is activated or shown as the current email in this subphase.

### Local checks required

- Run frontend build and backend syntax checks after pulling.
- Inspect all three role views.
- Use only separate test accounts and a test database for username conflicts, photo upload, approval and rejection tests.
- Cloudinary must be configured for photo-upload testing; no production environment settings were changed.


## Phase 4A — profile basics and photos

Implemented on `facilityfix-development`; local verification pending.

- Added a shared profile page for all three roles.
- Added editable name and unique username fields.
- Added active profile photo fields to User and avatar images in the workspace sidebar/top bar.
- Manager photo changes activate immediately.
- Reporter/Repairer photo changes create a pending manager-review request.
- Manager can list, approve and reject pending profile photo requests.
- Existing active photo remains unchanged during pending/rejected replacements.
- Name updates synchronize the associated authorization record for Reporter and Repairer.
- Added Manager and user navigation routes.

## Phase 4B — verified email changes

Implemented on `facilityfix-development`; local verification and provider configuration pending.

- Added `EmailChangeRequest` model with current/new address, workflow stage/status, hashed token and expiry.
- Added email request endpoint for authenticated users.
- Manager/Reporter requests send verification to the proposed email.
- Repairer requests require Manager approval before the verification email is sent.
- Existing email remains active until verification succeeds.
- Verification is a deliberate POST action from a public confirmation page (not an automatic GET).
- Verification tokens are single-use SHA-256 hashes with 30-minute expiry.
- Reporter/Repairer authorization email values are synchronized in a MongoDB transaction when the new email is verified.
- Added Manager email approval queue and review page.
- Added Resend REST API email sender. Requires `RESEND_API_KEY` and `EMAIL_FROM`; these secrets are not configured or stored in the repository.
- App refreshes the signed-in user's profile from `/api/auth/me` every 60 seconds so cross-session profile changes can update the workspace identity.

### Before end-to-end verification

- Configure Resend sender and environment variables separately for local and deployed environments.
- Confirm local `CLIENT_URL` points to the local Vite frontend and Render `CLIENT_URL` points to the deployed frontend.
- Use a separate development MongoDB database and Cloudinary folder for mutating profile tests.
- Run frontend build and backend syntax checks.
- Test Manager/Reporter verification, Repairer approval → verification, invalid/expired/reused token, duplicate email, and current-email preservation.
- Test photo approval/rejection and username uniqueness using test accounts.


## Phase 4 profile usability update

Added on `facilityfix-development`; local build and interaction testing for this update are pending.

- Shared Profile page now shows timed toast notifications for successful and failed personal-detail saves, email-change requests, and profile-photo uploads for Manager, Reporter and Repairer.
- Before upload, all three roles can reposition a square photo crop by dragging, adjust zoom, and reset the crop.
- The app sends a 512×512 JPEG generated from the selected crop to the existing profile-photo endpoint. Manager photos still activate immediately; Reporter/Repairer photos still enter Manager approval.
- No email-provider configuration or deployment was changed.


- Added a signed-in user's `DELETE /api/profile/photo` action. Manager, Reporter and Repairer can remove their own active profile photo; this clears the active photo fields and attempts to remove the associated Cloudinary asset. A pending replacement request is not cancelled.


## Confirmation modal cleanup

Added to `facilityfix-development`; frontend build and interaction testing pending.

- Added a reusable, accessible, centered Yes/No confirmation modal with overlay, Escape-to-cancel behavior, disabled controls while an action is processing, and mobile-friendly layout.
- Replaced browser-native confirmation prompts for profile-photo removal, Manager Reporter/Repairer access revoke/reactivation, and Manager approval/rejection of Reporter access requests.
- No `window.confirm`, `window.prompt`, or `window.alert` remains in those checked flows.


## Inbox and Manager announcements

Implemented on `facilityfix-development`; local frontend build and end-to-end checks are pending.

- Added per-recipient persistent `Notification` records with system/announcement source, category, message, optional action route, read timestamp, and sender metadata.
- Added `Announcement` records for Manager-authored messages, including audience and recipient-count history.
- Added authenticated Inbox APIs to list/filter messages, retrieve unread counts, mark one message as read, and mark all as read. Every read/update query is scoped to the signed-in recipient.
- Added Manager-only announcement APIs to view sent history, load active recipients, and send to all other active users, all active Reporters, all active Repairers, or one selected active user.
- Added shared Inbox page and sidebar unread counter for Manager, Reporter and Repairer; unread count refreshes on dashboard focus and every 30 seconds.
- Added Manager Announcements composer and sent history.
- Connected system notifications to ticket submission, assignment/reassignment, work started/completed/resolved, new Reporter access requests/approvals, Repairer email approval/rejection/verification, and profile photo submission/approval/rejection.
- Notifications are delivered best-effort after the underlying workflow succeeds, so a notification write failure does not undo a ticket or account operation.
- No deployment or production environment change was made.


## Stale-session recovery

- Updated the authenticated app shell so a 401 from `GET /api/auth/me` clears the invalid token and cached user from `sessionStorage`, resets user-specific counts, and returns the user to the login screen with a clear session-expired message.
- The current-user check now also runs when the browser tab regains focus, in addition to its periodic check. A late response from an older token cannot clear a newer login session.
- This does not change the server's token-version revocation behavior. Local browser testing is still required.


## Settings and appearance implementation update

Implemented on `facilityfix-development`.

- Added a shared Settings page and navigation entry for Manager, Reporter and Repairer.
- Added Light, Dark and System appearance choices.
- Saved the selected preference in this browser's local storage.
- System mode follows the device's current appearance preference and responds when the operating-system preference changes.
- Added theme-aware CSS tokens for page backgrounds, cards, text, borders and form surfaces, plus dark-mode refinements for common workspace elements.
- The selected appearance is applied at the document root, so it applies across the signed-in workspace and public pages.

### Additional profile-photo feedback refinement

- Manager profile-photo approval/rejection feedback now uses the same fixed top-right toast presentation as the My Profile page.
- Success and error feedback automatically dismisses after four seconds and can also be dismissed manually.
- Persistent page-level error text remains reserved for page-loading failures.

### Local verification still required

1. Pull the latest `facilityfix-development` branch.
2. Run `npm --prefix client run build`.
3. Open Settings as Manager, Reporter and Repairer; confirm the page is available to all three roles.
4. Switch among Light, Dark and System, navigate to other pages, then reload; confirm the preference persists.
5. In System mode, change the device appearance setting and confirm FacilityFix follows it.
6. Review major screens and forms in both Light and Dark modes, including narrow/mobile layout.
7. Reject a test profile-photo request and confirm the message appears as a top-right toast and disappears automatically.

No production branch, deployment or environment configuration was changed.


## Manager access-change toast feedback

Implemented on `facilityfix-development`; local browser verification pending.

- Successful Reporter or Repairer access revocation/reactivation now displays the shared top-right success toast.
- Failed access-change requests display the shared top-right error toast.
- Toasts auto-dismiss after four seconds and can be manually dismissed.
- Toast state is cleared on ManagerPage unmount and any existing timeout is cancelled before another toast is shown.
- Added matching dark-mode toast colours.
- Existing access confirmation modal and backend authorization requests are unchanged.


## API rate-limit and polling correction

Implemented on `facilityfix-development`; local verification pending.

- Replaced the single low global API allowance (300 requests per 15 minutes per IP) with a 600-request allowance per signed-in bearer session.
- Unauthenticated API requests remain grouped by IP. The stricter failed-login and registration-specific limits remain unchanged.
- The bearer token is SHA-256 hashed for use as the rate-limit key; the raw token is not used as the in-memory key.
- Manager data refresh, Reporter access-request refresh and Repairer assigned-job refresh now run every 60 seconds instead of every 15 seconds and pause while their tab is hidden.
- The unread-count refresh now runs every 60 seconds instead of every 30 seconds and pauses while hidden.
- Current-user/profile refresh now runs every 120 seconds instead of every 60 seconds and pauses while hidden.
- These changes reduce routine polling and prevent authenticated users sharing an IP address from consuming one common API bucket.
- Server middleware syntax was checked against the development-branch source. Full local verification still requires pulling the branch, restarting the backend and building the frontend.


## Phase 6 — session-aware caching and navigation

Implemented on `facilityfix-development`; local build and browser verification are pending.

### What changed

- Added `client/src/utils/sessionCache.js`, a shared in-memory cache scoped by the current bearer session and resource key.
- Cache freshness defaults to 30 seconds. Fresh results are reused on page visits; stale results remain visible while a background refresh runs.
- Concurrent requests for the same session/resource are deduplicated.
- Invalidated in-flight responses are prevented from overwriting newer results.
- Cache data is cleared when the current session logs out or is invalidated by a 401 session-expiry response.
- Manager, Reporter and Repairer ticket data is shared across their related Overview, Tickets, Assigned Jobs and Work History screens.
- Manager reporter/repairer lists and Reporter access tabs reuse cached data.
- Inbox pages cache their filter results; read and mark-all-as-read actions invalidate the other filter caches and update the current view.
- Manager announcements and recipient choices, profile details, Manager photo/email request queues are cached.
- Relevant ticket, assignment, authorization, profile and Inbox mutations invalidate or update affected cache entries.
- Frequently changing workspaces revalidate data every 60 seconds while visible and pause background polling in hidden tabs. Manual refresh buttons force a fresh request.
- My Profile does not poll while the user is editing; navigation or the Refresh action revalidates it.

### Cache scope and limits

- The cache is in memory for the current browser tab/application lifetime. A full page reload starts a fresh cache and the first visit fetches data again.
- The cache is not written to localStorage or sessionStorage, is not shared between browser tabs, and is isolated by the signed-in bearer session.
- It does not replace backend authorization or server-side data validation.

### Validation performed so far

- Ran a source-level behavioral smoke test of the cache utility: successful fetch, reuse within the freshness window, separation between two session tokens, explicit cache update and clearing on logout all behaved as expected.
- Scanned the affected page sources for malformed refresh-button JSX handlers, obsolete no-argument refresh calls and missing cache imports; the scan found no remaining issues.
- A local Vite production build and browser interaction tests have not yet been run for this phase.

### Local verification checklist

1. Pull the development branch and run `npm --prefix client run build`.
2. As Manager, revisit Overview, Tickets, Reporter/Repairer management, Inbox, Announcements, Profile and request queues. Confirm cached content appears without a full-page loading state after the first visit.
3. Test ticket assignment, Reporter/Repairer authorization changes, profile changes, Inbox read actions and announcement sending; confirm the next visit shows updated data.
4. As Reporter, visit Overview and My Tickets, submit or edit a test ticket, then revisit both pages and confirm the ticket list and sidebar count update.
5. As Repairer, visit Overview, Assigned Jobs and Work History; acknowledge a test assignment and update its status, then confirm related pages refresh.
6. Switch Inbox filters and mark one or all messages as read; verify unread totals and cached filters remain consistent.
7. Confirm manual Refresh forces a new request and switching away from/reopening a page during the same app session reuses data.
8. Reload the entire page and confirm the first page visit fetches fresh data again; this is expected for the current in-memory cache design.

No backend, production branch, deployment, environment configuration or production data was changed by Phase 6.

## Blueprint Phase 8 — Transactional email notifications

Implemented on `facilityfix-development`. Local Node test execution and real Resend delivery verification remain pending.

### Implemented

- Extended `server/services/email.js` with a reusable Resend `sendEmail()` function supporting plain-text and HTML content, optional idempotency keys, recipient/content validation and consistent provider errors.
- Preserved `sendVerificationEmail()` by routing it through the shared sender; its verification URL is HTML-escaped.
- Added `server/services/ticketEmails.js` with three FacilityFix email templates:
  - Reporter confirmation after ticket submission.
  - Newly assigned Repairer job notification, including Manager instructions when present.
  - Reporter notification after Manager resolution.
- Integrated the emails into the existing Reporter ticket creation, Manager assignment/reassignment and Manager resolution routes. Repairer status changes do not trigger extra transactional emails.
- Added email-delivery timestamps to the Ticket model. Assignment event identity remains stable when the same assignment request is retried; failed assignment and resolution deliveries can be retried by repeating the corresponding action.
- Uses Resend's `Idempotency-Key` for each email event. Resend documents a 24-hour idempotency window and requires the same request payload for reuse of a key: https://resend.com/blog/engineering-idempotency-keys.
- Provider failures are caught and logged without rolling back a successfully saved ticket operation. Email tracking fields are excluded from ticket API responses.
- Added Node built-in test files under `server/services/` and changed the server test script to `node --test`. No new package dependency was added.

### Source-level checks performed

- JavaScript syntax compilation passed for the changed services, ticket route, model and both test files.
- Mocked Resend runtime checks passed for recipient and subject handling, idempotency headers, all three templates, HTML escaping, local application links, missing `CLIENT_URL`, missing Resend configuration, non-success provider responses, safe failure handling and existing verification-email compatibility.
- Route-structure checks confirmed that each email call is inside its intended ticket lifecycle route and that the Repairer status route does not send a transactional email.
- These checks do not replace running the actual Node test runner or sending through a configured Resend account.

### Local verification required after pulling

1. Run `npm --prefix server test`.
2. Run `node --check server/routes/tickets.js`, `node --check server/services/email.js`, `node --check server/services/ticketEmails.js` and `node --check server/models/Ticket.js`.
3. Configure local `RESEND_API_KEY`, `EMAIL_FROM` and `CLIENT_URL` in `server/.env`; never commit the credentials.
4. Use a confirmed development database and test accounts to exercise ticket submission, assignment/reassignment and resolution.
5. Verify each email's recipient and content, then repeat assignment/resolution actions to confirm no duplicate email is sent after a successful delivery.
6. Temporarily test with unavailable email configuration or a controlled provider failure and confirm the ticket operation still succeeds.

Do not run data-changing workflow tests against production or a database whose separation from production has not been confirmed. Do not deploy until local verification and provider configuration are complete.

## Blueprint Phase 9 — Security and account management

Security audit and targeted hardening have been applied to `facilityfix-development`. Local test execution and safe end-to-end verification remain pending.

### Changes implemented

- Reporter and Repairer access revocation now increments the linked user's `tokenVersion`, invalidating all currently issued sessions.
- Reactivating a previously revoked Reporter or Repairer also increments `tokenVersion`. A token issued before revocation cannot become usable again after access is restored; the user must sign in again.
- Uploads still enforce the existing 5 MB and one-file limits and accepted MIME types. The upload middleware now also checks the JPEG, PNG or WebP file signature against the declared MIME type before either ticket or profile images reach Cloudinary.
- Authorized Reporter/Repairer registration now enforces bcrypt's 72-byte password input limit, matching the Reporter access-request flow.
- The initial Manager setup script also enforces bcrypt's 72-byte limit, while retaining its existing 12-character minimum.
- Added five Node built-in tests for accepted image signatures, MIME/signature mismatch, unsupported formats and invalid input.

### Existing protections confirmed during the audit

- Protected APIs use JWT verification, active-account checks, token-version checks and role authorization.
- Reporter and Repairer requests additionally require a matching active authorization record.
- Manager-only management routes use server-side Manager authorization.
- Login and registration have dedicated rate limits, with an additional API-wide rate limit.
- Helmet security headers and an explicit CORS origin allowlist are enabled.
- Email-change verification uses a random single-use token stored as a SHA-256 hash, with a 30-minute expiry; Reporter/Repairer authorization email updates are part of the same MongoDB transaction.
- Profile photo changes for Reporter/Repairer remain subject to Manager approval; Managers can manage their own photo directly.

### Local verification required

1. Pull `facilityfix-development`.
2. Run `npm --prefix server test`. The suite now contains the existing eight email tests plus five image-validation tests.
3. Run `node --check` on `server/routes/auth.js`, `server/routes/manager.js`, `server/middleware/upload.js`, `server/utils/imageValidation.js` and `server/scripts/createManager.js`.
4. Do not test revocation/reactivation or image-upload mutations against the original database. Those end-to-end checks must wait until an isolated development environment is available and explicitly confirmed.
5. In that isolated environment, verify Reporter and Repairer revocation blocks an existing token, reactivation still rejects the old token, and a fresh login works. Also test valid and MIME-mismatched image uploads for both ticket and profile endpoints.

No production branch, deployed service, production database or production environment setting has been changed.

## Blueprint Phase 9 — local automated verification update

The user pulled the Phase 9 security changes and confirmed the following checks on the local development environment:

- `npm --prefix server test`: **13 tests passed, 0 failed** (8 email-service tests and 5 image-validation tests).
- `node --check server/routes/auth.js`: passed.
- `node --check server/routes/manager.js`: passed.
- `node --check server/middleware/upload.js`: passed.
- `node --check server/utils/imageValidation.js`: passed.
- `node --check server/scripts/createManager.js`: passed.

These results verify the automated tests and JavaScript syntax only. End-to-end account revocation/reactivation and real file-upload checks remain pending and must be performed only in an isolated development database/environment. No production account, ticket, file or deployment was changed.

## Blueprint Phase 6 — Settings completion update

The Settings implementation has been expanded on `facilityfix-development`. Local frontend build and role-by-role visual verification are pending.

### Settings now includes

- **Account:** displays the signed-in user's active name, email, role and account status, with a shortcut to My Profile for personal details and the verified email-change workflow.
- **Security:** provides a direct sign-out action using the existing server-enforced logout/session revocation.
- **Appearance:** Light, Dark and System choices are saved to the signed-in User account, not just browser local storage. The selected value is returned by login and `/api/auth/me`, so it is restored on another browser/device and applied when the user signs in.
- **Role-specific default start page:**
  - Manager: Overview, New Tickets or All Tickets.
  - Reporter: Overview, Report an Issue or My Tickets.
  - Repairer: Overview, Assigned Jobs or Work History.
- **Workspace shortcuts:** quick links to common screens for the signed-in role. These link to the existing pages and do not duplicate Manager administration workflows.
- Preference saves show success/error feedback and update the current client session without overwriting other saved preferences.

### Backend changes

- Added `User.preferences.appearance` and `User.preferences.defaultWorkspace`.
- Added authenticated `PATCH /api/profile/preferences` with strict field validation.
- Server checks that the selected default page belongs to the signed-in user's role.
- Login, current-user, and profile responses include saved preferences.
- The workspace root and role-specific root routes honour the saved default start page.
- Added six model tests for default preference values, accepted appearance/start-page values and rejected unsupported values.
- No new dependency or email-provider configuration is required for Settings.

### Local verification required before sign-off

1. Pull `facilityfix-development`.
2. Run `npm --prefix server test` (the existing 13 tests plus 6 new User preference tests; expected total: 19).
3. Run `npm --prefix client run build`.
4. Run `node --check server/models/User.js`, `node --check server/routes/profile.js` and `node --check server/routes/auth.js`.
5. Sign in separately as Manager, Reporter and Repairer. Confirm each role sees only its own default start-page options.
6. Change appearance and default start page, refresh, sign out/in, and verify preferences persist. Cross-device sync can be verified by signing in on another browser/device.
7. Review the Settings layout in Light, Dark and System modes on desktop and mobile; confirm account details, buttons, select control and workspace shortcuts remain readable and usable.
8. Confirm the Settings Sign out action logs out successfully for each role.

Do not mutate genuine account preferences until the user chooses to test them. For role-specific saved-preference verification, use the user's ordinary preference choices only if they explicitly want to test on their real account; otherwise wait for a properly isolated test environment. No deployment or production data was changed.

## Blueprint Phase 6 — Settings automated verification update

The user pulled the Settings account-preference changes and confirmed these local checks:

- `npm --prefix server test`: **19 tests passed, 0 failed**.
- `npm --prefix client run build`: passed with Vite 8.3.5; 45 modules transformed.
- `node --check server/models/User.js`: passed.
- `node --check server/routes/profile.js`: passed.
- `node --check server/routes/auth.js`: passed.

The automated model tests cover default values, valid Light/Dark/System choices, valid role-specific start pages and rejection of unsupported preference values. The frontend production build also completed successfully.

### Remaining Settings sign-off

Visual and interaction verification is still required while signed in as Manager, Reporter and Repairer:

1. Confirm the account, security, appearance, default start page and workspace shortcuts sections are present.
2. Change appearance and verify it survives navigation, refresh and a fresh sign-in.
3. Change the default start page and verify the appropriate role workspace opens there on the next entry.
4. Confirm each role sees only its own start-page choices.
5. Inspect desktop and mobile layouts in Light, Dark and System modes.
6. Test the Settings sign-out action for each role.

No real account data was modified by the build or automated tests. Do not change preferences on genuine accounts unless the user chooses to do so for testing.




## Phase 5 — Inbox and ticket messaging (11 December 2026)

### Implemented checkpoint

- Added `TicketConversation` and `TicketMessage` models. A ticket can have one shared (`public`) thread and one Manager/Repairer-only (`internal`) thread.
- Added server-side participant checks for all conversation list, read, send and mark-read operations.
- Manager can access both conversation types; Reporter can access only the shared thread on their own tickets; Repairer can access a ticket's threads only while currently assigned to it.
- Internal discussion is unavailable to Reporter accounts. The server rejects internal messages when a ticket has no current Repairer assignment.
- Assignment changes revoke the prior Repairer's access through live relationship checks, retain existing messages, and mark the former assignee's message alerts as read while removing their stale conversation links. The new assigned Repairer can read retained history. The open thread is re-authorized periodically and clears locally after access is revoked.
- Added message sender/role snapshots, timestamps, 4,000-character message validation, cursor-based older-message pagination, and per-user conversation read state.
- Added generic message notifications to other current participants. Notification content does not include the private message body.
- Split the Inbox into Messages and Notifications while preserving the previous notification filters, mark-read actions and Manager announcements.
- Added account-synchronised Inbox Settings: default Messages/Notifications tab, optional notification categories, and automatic/manual read behaviour for conversations and notifications.
- Account-access, email-verification and security notices bypass optional notification preferences.
- No message attachments, read receipts visible to other participants or automatic message deletion are included in this first pass.

### Files added or updated

- Added `server/models/TicketConversation.js` and `server/models/TicketMessage.js`.
- Added `server/models/TicketConversation.test.js` and `server/models/TicketMessage.test.js`.
- Added `server/utils/ticketConversationAccess.js` and tests.
- Added `server/utils/notificationPreferences.js` and tests.
- Added `server/routes/messages.js`; mounted `/api/messages`.
- Updated `server/models/User.js`, `server/models/Notification.js`, `server/services/notifications.js`, `server/routes/profile.js`, `server/routes/auth.js`, `server/routes/announcements.js` and `server/routes/tickets.js`.
- Added `client/src/components/MessagesInboxPanel.jsx`; updated `client/src/pages/InboxPage.jsx`, `client/src/pages/SettingsPage.jsx` and `client/src/App.css`.

### Local verification required

1. Pull `facilityfix-development`.
2. Run `npm --prefix server test` and `npm --prefix client run build`.
3. Confirm the server starts against the isolated `facilityfix_local_development` database.
4. Test a shared Reporter–Manager–Repairer message thread and a private Manager–Repairer discussion.
5. Confirm the Reporter cannot see or open internal discussion routes.
6. Reassign a local test ticket and confirm the previous Repairer loses access while the new assignee retains the thread history.
7. Verify unread indicators, message notifications, manual/automatic read behaviour, Settings persistence and responsive desktop/mobile presentation.
8. Verify older message pagination and ensure the existing Notifications and Manager Announcements still work.

No local test run or browser verification of the Phase 5 changes has yet been reported. No production environment, deployed service or `main` branch was changed.

## Product-design notes — Inbox messaging (11 December 2026)

The Phase 5 product decisions below have now been implemented on `facilityfix-development`:

- Inbox is divided into **Messages** and **Notifications**; the existing notification filters, Manager announcements and read actions remain available.
- Each ticket has one shared Reporter–Manager–current assigned Repairer conversation and a separate internal Manager–current assigned Repairer discussion.
- Reporters cannot access internal discussions. A Repairer can access conversations only while currently assigned to the ticket. Manager access is retained for oversight and historical review.
- Reassignment immediately removes the former Repairer's access; messages are retained and available to the new assigned Repairer. Unread message alerts for the former assignee are cleared.
- Messages store sender/role snapshots and timestamps. Per-user conversation unread state supports automatic mark-on-open or manual mark-as-read. Older messages are paginated.
- Settings stores each user's default Inbox view, optional notification categories and read behaviour. Account-access, email-verification and security notices are not affected by optional notification preferences.
- Attachments and participant-facing read receipts are not in the initial scope. Messages are not automatically deleted; a formal retention and cleanup policy remains undecided.
- **View Profile from tickets** is implemented; see the Phase 4 checkpoint below for the fields, role relationship checks and email visibility policy.
- Repairer responsibilities remain: review assigned work, communicate progress, move jobs through In Progress and Work Completed; Manager performs final resolution.


## Confirmed product scope — one building (11 December 2026)

The developer confirmed FacilityFix will initially manage a single physical building containing internal spaces such as washrooms and rooms. It is not a multi-building campus system.

Design direction still to be finalised:
- One shared Facility Profile visible to Manager, Reporter and Repairer.
- Manager edits official facility details and maintains the internal location catalogue; Reporter and Repairer view it.
- Ticket locations should be selected from a structured building location catalogue, with a proposed Floor/Level → Space type → Specific space hierarchy.
- The location catalogue must be available consistently to Reporter ticket submission, Manager ticket management and Repairer assigned jobs.
- Exact Facility Profile fields, location fields/categories, and location-selection behaviour remain open.

This is a confirmed scope note and a design proposal only. No code has been changed.


### Confirmed building layout — multiple floors (11 December 2026)

The developer confirmed the single building contains multiple floors. The location model should support **Facility → Floor/Level → Space type → Specific space/name**. Actual floor labels/count and the catalogue of spaces remain to be supplied/decided. This is a product-scope note only; no code has changed.


### Confirmed location-category decision — predefined and custom types (11 December 2026)

The developer confirmed FacilityFix will support both built-in space types and Manager-created custom space types. The Manager maintains categories and specific spaces per floor. Reporters select from configured locations when creating tickets; they do not manage the building catalogue. The selected location is visible consistently to Manager, Reporter and assigned Repairer. This is agreed product scope; no implementation is claimed.


## Confirmed initial Manager provisioning authority — developer-controlled (11 December 2026)

The developer confirmed they will securely provision the first Manager account. The developer is not an in-app role. There are only three FacilityFix roles: Manager (highest application authority), Reporter and Repairer. The first Manager is created through a trusted server-side provisioning process, never public self-registration. The Manager then signs in and configures the Facility Profile, floors and spaces. Reporter access remains Manager-approved and Repairer access remains Manager-authorised. The existing initial Manager creation script is the starting point. This is an agreed design decision; no application code changed.


### Confirmed first-login facility onboarding rule (11 December 2026)

The developer approved a guided, resumable first-time setup wizard for the initial Manager: facility information → floors → spaces/locations → review. The Manager must register the facility, add at least one floor, and register at least one initial space under a floor before completing setup and accessing the normal dashboard. The Manager is not required to enter every space during onboarding; additional floors and spaces can be added later from Facility Information. Setup progress must be saved so it can be resumed after leaving or closing the browser. Exact mandatory facility fields and validation rules remain to be designed. This is agreed scope; no application code changed.


### Facility Profile fields — agreed baseline (11 December 2026)

Agreed Facility Profile baseline for the single-building deployment:
- Required: official facility name and physical address/location (including city/town, region/state and country).
- Optional: facility logo, description, official contact email and main contact phone; these can be added later.
- Facility information is distinct from the Manager's personal profile.
- All three roles can view it. Only the Manager can edit it; Reporter and Repairer have read-only access.
- Optional branding/contact information must not block initial onboarding.

This records the approved product structure; no Facility Profile feature has yet been implemented by this decision.


### Confirmed floor-order management (11 December 2026)

The developer approved Manager-controlled floor reordering. Reordering affects only display order in Facility Information and location selectors; it must not rename floors, change floor/space identities, or alter historical ticket location references. This is agreed design scope; not yet implemented.


### Confirmed space creation methods (11 December 2026)

The developer approved both individual and bulk space creation for the Manager. Each space must retain its own stable ID and floor/category/name information. Bulk creation should validate each entry and clearly report invalid or duplicate entries. Ticket references and historical location snapshots must remain tied to the individual space. The exact bulk-entry UI remains a design detail. This is agreed product scope; not yet implemented.


### Confirmed Reporter location fallback (11 December 2026)

The developer approved a **Location not listed** fallback in Reporter ticket submission. Reporters normally choose a registered active floor/type/space, but when the affected area is missing they can enter a required free-text location description and submit the ticket. The ticket must preserve that description as a historical snapshot, distinct from a registered location reference. The Manager can decide whether to add the missing location to the official catalogue; Reporters cannot edit the catalogue. Exact Manager notification/review workflow remains open. Agreed scope only; not implemented.


### Confirmed unlisted-location review workflow (11 December 2026)

Agreed behaviour:
- Unlisted-location ticket submissions create a Manager in-app notification and a visible review flag on the ticket.
- Email notifications for this event are explicitly deferred until the developer has acquired and verified a sending domain.
- The Manager may either add the missing location to the catalogue or mark the location review complete without adding it when no catalogue change is necessary.
- Location review is independent of ticket status and must not block the maintenance workflow.
- The ticket preserves the original Reporter-entered location snapshot.
- Review-state labels/audit details remain to be designed.

This is agreed product scope; no code is claimed as implemented.


## Reports and ticket-history design — 11 December 2026

The developer approved a dedicated Reports area; design only, not implemented.

- Manager: facility-wide reports plus reports filtered to an individual Reporter or Repairer.
- Reporter: reports/history restricted to their own submitted tickets.
- Repairer: reports/history restricted to their assigned jobs and work history.
- Proposed report groups: ticket history, maintenance trends, Repairer workload, and location-based reports.
- Candidate filters: date range, status, urgency, floor/space, Reporter and Repairer. Manager-set priority remains a planned filter only after the Manager UI supports assigning and changing priority.
- CSV and PDF are the proposed initial export formats. Exports must respect role permissions and active filters.
- Report totals must be derived from stored ticket records/history. Historical location and assignment information must remain accurate after later changes.
- Final metrics, export permissions for Reporter/Repairer, report layouts and audit-history requirements remain to be designed.


## Confirmed 30-minute inactivity sign-out policy (11 December 2026)

The developer requires automatic sign-out after 30 minutes without user activity for Manager, Reporter and Repairer.

- Real user interaction resets the idle clock; passive/background polling and automatic refreshes do not.
- The client must check elapsed time again when a hidden tab/device becomes active, so sleep/throttling cannot extend the session.
- The backend must reject an idle session after 30 minutes; frontend-only sign-out is insufficient.
- Recommended UX: warn at 28 minutes with a Stay signed in action; if no action occurs, sign out at 30 minutes and explain the timeout on the sign-in screen.
- Architecture note: current logout endpoint increments User tokenVersion and therefore revokes all sessions for that account. Idle expiry should ideally be per browser/device session, so it does not log a user out of another actively used device. Design per-session tracking/revocation while preserving account-wide revocation for security events.
- The 30-minute limit and all-role coverage are agreed. The warning timing/wording is a recommendation. This feature has not been implemented or tested.


# Consolidated roadmap checkpoint — 11 December 2026

The current authoritative phase sequence is now the 12 implementation phases (1–12) plus Phase 0 project control, recorded in `IMPLEMENTATION_PLAN.md`:

0. Baseline and project control.
1. Facility data foundation.
2. Manager onboarding and Facility Information.
3. Ticket location integration.
4. View Profile from tickets.
5. Inbox and ticket messaging.
6. Reports and exports.
7. Settings completion.
8. 30-minute inactivity session security.
9. Email service activation after a verified sending domain is available.
10. Security, data integrity and audit.
11. Full application verification.
12. Release and deployment, approval-gated.

**Current active phase: Phase 5 — Inbox and ticket messaging. Phase 2 setup and Phase 3 location integration have been exercised locally; Phase 4 automated checks passed, with the profile modal click still to be confirmed. Phase 5 local verification is pending.**

The existing access, ticket workflow, profile, Settings, caching, email code and security work remains part of the existing codebase and will be preserved and verified; this roadmap is not a reason to rebuild it. The new feature phases are sequenced so the facility model is established before onboarding, ticket-location selectors, reports or messaging depend on it.



## Phase 1 — Facility data foundation: implementation checkpoint

**Status: Backend source and model validation are implemented; the full server test suite has passed locally. Isolated-database endpoint and permission verification remains pending.**

Files added:
- `server/constants/facility.js` — single-facility key, built-in space categories and name normalization.
- `server/models/Facility.js` — singleton Facility model with embedded floors, space types and spaces, stable subdocument IDs, validation and setup state.
- `server/models/Facility.test.js` — 14 model validation tests.
- `server/routes/facility.js` — authenticated facility read and Manager-only facility/floor/category/space/setup APIs.

Existing file updated:
- `server/server.js` — mounts `/api/facility`.

Implemented API capabilities:
- Manager setup status, initial facility creation, facility detail updates and setup completion.
- All-role facility viewing after setup completion; Manager can view draft and archived records.
- Floor creation, rename, reorder and archive (archiving is blocked while active spaces remain; a completed facility retains an active floor).
- Built-in space categories plus Manager-created custom categories; custom categories can be renamed/archived subject to usage checks, while built-in categories are protected.
- Individual and bulk space creation (up to 100 per request with all-or-nothing validation), editing/moving and archiving.
- Duplicate active names are prevented within the relevant scope. Stable floor/space IDs are preserved when display names or floor order change.
- Setup completion requires at least one active floor and one active space.

Verification performed in this work session:
- JavaScript source compilation checks passed for all five changed/added JavaScript files using the available V8 parser.
- The Node test runner, database-backed route tests, local development server and frontend build have **not** been run in this work session.
- No facility records or user accounts were created or modified. No production configuration, deployment or `main` branch was changed.

Next local verification after pulling `facilityfix-development`:
1. The user has run `npm --prefix server test`: **33 passed, 0 failed** (19 existing tests + 14 Facility model tests).
2. `node --check server/constants/facility.js`
3. `node --check server/models/Facility.js`
4. `node --check server/models/Facility.test.js`
5. `node --check server/routes/facility.js`
6. `node --check server/server.js`

After those pass, perform endpoint and permission checks only against a confirmed isolated development database with an approved test Manager account. Phase 1 remains open until those checks are completed.


### Phase 1 validation correction — duplicate-name checks (11 December 2026)

The user's first local test run exposed two failures:
- Duplicate active floor names ignoring case.
- Duplicate active space names on the same floor.

Root cause: the Facility parent `pre("validate")` hook depended on each embedded subdocument's derived `nameKey`, but those child values were not reliably populated at the time the parent-level duplicate check ran.

Fix applied on `facilityfix-development`:
- Parent-level duplicate validation now normalises the actual floor, space-type and space names directly using the shared `normalizeName()` helper.
- Added an additional regression test for duplicate active custom space-type names, which had the same underlying timing exposure.
- The three affected checks now cover floor names, category names and space names consistently, ignoring case and repeated whitespace.

Post-fix source syntax parsing passed for `server/models/Facility.js` and `server/models/Facility.test.js`. This is a source parse check, not the Node test runner. The user must rerun `npm --prefix server test` locally to verify the fix.

Updated expected local test count: **32 total** (19 previously passing tests + 13 Facility model tests). Phase 1 remains open until the full suite passes and the five Phase 1 `node --check` commands complete successfully.


### Phase 1 duplicate-validation follow-up — schema-level array validators

The developer reran the earlier parent-hook correction and confirmed the duplicate-floor and duplicate-space tests still failed. The prior correction is superseded.

A second correction has now been applied on `facilityfix-development`:
- Moved duplicate active floor-name validation to a custom validator on the `floors` document-array schema path.
- Moved duplicate active space-type-name validation to a custom validator on the `spaceTypes` document-array schema path.
- Moved duplicate active space-name-per-floor validation to a custom validator on the `spaces` document-array schema path.
- Validators normalise the actual submitted names directly and compare case-insensitively after collapsing repeated whitespace.
- Updated the tests to assert the relevant array validation error paths and messages.

Why this approach: Mongoose supports validators on schema paths, including array/document-array paths, where the validator receives the array value. See the official Mongoose validation documentation. This avoids relying on manually invalidating dynamically indexed nested paths from the parent pre-validation hook.

Post-change source syntax parsing passed for:
- `server/models/Facility.js`
- `server/models/Facility.test.js`
- `server/routes/facility.js`

**Historical note:** at the time this correction was committed, the actual Node test runner had not yet been rerun and the expected count was 32. This was superseded by the subsequent local run recorded below: 33 tests passed, including the added required-creator test.

### Phase 1 local test confirmation — 11 December 2026

The user pulled commit `d25cbc2` on `facilityfix-development` and ran:

```powershell
npm --prefix server test
```

**Result: 33 tests passed, 0 failed, 0 skipped.**

The passing suite includes 14 Facility model tests covering:
- Singleton/default draft state and the built-in category list.
- Required facility identity/location fields and required creator reference.
- Optional contact fields and contact-email validation.
- Predefined/custom space types.
- Case/whitespace-insensitive uniqueness for active space types and floors.
- Same-floor space-name uniqueness while allowing the same name on different floors.
- Active-space floor references and completed-facility requirements.

The other 19 existing tests also passed (appearance preferences, email-service behaviour and image-signature validation).

This confirms the full server test suite locally. It does **not** yet confirm live API behaviour, route-level authorization against a database, the local frontend build, or end-to-end onboarding. Those checks must use a confirmed isolated development database and approved test Manager account. No production data or deployment was touched.

## Phase 1 API source review and verification boundary

The Facility route implementation was reviewed directly from the current development-branch source.

Source review confirms:
- The router applies `requireAuth` to all Facility endpoints.
- Facility creation, edits, floor/category/space management and setup completion use Manager-only authorization.
- The setup-status endpoint is Manager-only.
- Other authenticated roles can read the Facility only after setup is complete; draft Facility information is not exposed to Reporter or Repairer.
- Duplicate, reference and archive constraints are validated in the route/model layers.

**Not verified:** no authenticated requests were sent to a running local API, and no database records were created or changed. The local `MONGODB_URI` target is not confirmed as separate from production. Do not run write-based endpoint checks until a verified development database is available. This is a verification limitation, not an additional in-app feature.

## Phase 2A — first-login Manager setup wizard

**Implementation added on `facilityfix-development`; local build and browser verification pending.**

Files added/updated:
- Added `client/src/pages/FacilitySetupPage.jsx`.
- Added `API_URLS.facility` to `client/src/config/api.js`.
- Updated `client/src/App.jsx` with a Manager facility-setup status gate and the authenticated `/facility-setup` route.
- Updated `client/src/App.jsx` so the setup route uses a focused layout with a sign-out action instead of the normal workspace navigation.
- Added responsive, theme-token-based styling to `client/src/App.css`.

Wizard behaviour:
- After Manager login, the app checks `GET /api/facility/setup/status`. Managers with no facility or an incomplete setup are directed to `/facility-setup` before entering the normal Manager workspace.
- The wizard loads an existing draft and resumes based on saved facility/floor/space records. It does not rely on local browser-only form state to preserve progress.
- Step 1 saves required building identity/address fields and optional description/contact details using the existing Facility API.
- Step 2 adds floors.
- Step 3 supports adding a custom space type, adding one space, and bulk-adding spaces to a selected floor.
- Step 4 reviews the saved facility, floors, space types and spaces, then calls the existing setup-completion endpoint.
- The wizard requires at least one floor and one space before allowing completion.
- On successful completion, the Manager is returned to the normal Manager overview.
- No database credentials, environment variables, Manager accounts, Facility records, production settings or deployment targets were changed by this implementation.

**Current verification required:** pull the latest development branch and run `npm --prefix client run build`. If the build passes, test the wizard only after a verified development database is available. Until then, do not enter real Facility details into an environment that may use production data.

## Phase 2B — shared Facility Information page

**Implementation added on `facilityfix-development`; combined frontend build passed locally. Browser verification pending.**

Files added/updated:
- Added `client/src/pages/FacilityInformationPage.jsx`.
- Updated `client/src/App.jsx` with a shared `/facility` route and navigation entry for Manager, Reporter and Repairer.
- Updated `client/src/App.jsx` page title mapping for Facility Information.
- Updated `client/src/App.css` with responsive styles using the existing theme variables.

Behaviour:
- All three roles can view the saved Facility Profile and active floors, space types and spaces.
- Reporter and Repairer views are read-only.
- The Manager can update official Facility Profile details (name, physical address, city, region, country, description, contact email and phone).
- The Manager can add, rename, reorder and archive floors. Floor archival is disabled while active spaces remain and when it would leave a completed facility without an active floor.
- The Manager can add custom space categories, rename/archive custom categories, and see predefined categories as protected.
- The Manager can add one space or bulk-add up to 100 spaces, edit/move spaces, and archive spaces. UI safeguards mirror the backend's minimum active space/category constraints.
- Archived catalogue records remain visible to the Manager for reference and are not exposed in the read-only role views.
- All operations use the existing authenticated `/api/facility` endpoints. No new database collections or endpoints were added.

**Local build confirmation:** after pulling the combined changes through commit `2fb82b7`, the user ran `npm --prefix client run build`: Vite 8.3.5 transformed 47 modules and completed successfully in 1.77 seconds. Browser interaction checks remain pending. No live database/API writes, facility records, production settings, or deployment targets were touched.


## Phase 3 — Ticket location integration (11 December 2026)

### Implemented checkpoint

- Added a shared Reporter location selector with the agreed floor → space type → specific space flow and a search field for spaces.
- Added the `Location not listed` fallback with a required Reporter-entered description.
- The selector reads the active facility catalogue. Archived floors, categories and spaces are not selectable.
- Reporter ticket creation and editing now submit the structured location selection.
- The API re-reads the Facility record and validates that the selected floor, category and space still exist, are active, and belong together. A stale or mismatched selection is rejected.
- Ticket records retain the existing human-readable `location` field and add stable facility/floor/space IDs plus a name snapshot. Older ticket records and legacy string payloads remain compatible.
- Unlisted locations are saved with a pending review state and trigger an in-app Manager notification. This state does not change or block ticket status transitions.
- Added a Manager review panel to All Maintenance Tickets. The Manager can add the reported location as a new catalogue space on an active floor/category, or mark it reviewed without adding it.
- The Manager review endpoint is role-protected, validates duplicate active space names, records the review action/time/Manager, and notifies the Reporter.
- The ticket's submitted location snapshot remains intact after catalogue review; all role views continue to use the ticket's human-readable location.
- Added five Ticket model tests for legacy compatibility, registered references, and unlisted review requirements.

### Files changed

- `server/models/Ticket.js`
- `server/models/Ticket.test.js` (new)
- `server/routes/tickets.js`
- `client/src/components/FacilityLocationSelector.jsx` (new)
- `client/src/pages/ReporterPage.jsx`
- `client/src/pages/TicketsPage.jsx`
- `client/src/App.css`

### Verification state

- The 47-module frontend build passed before these Phase 3 changes. A fresh build has not yet been run.
- The five new Ticket model tests have been added but have not yet been run; the existing server test suite has not been rerun after these changes.
- No live facility or ticket records were created or modified by the implementation work.
- The facility setup wizard has rendered locally, but its save/persisted-data flow has not yet been exercised. Phase 3 end-to-end checks require the local development facility to have a completed setup with at least one active floor and space.
- Do not test data-changing workflows against production.

## Phase 4 — View Profile from tickets (11 December 2026)

### Implemented checkpoint

- Added a reusable ticket participant profile preview modal with loading, error and retry states, Escape/backdrop/close handling, responsive layout and theme-aware styling.
- Added **View Reporter profile** to Manager ticket cards.
- Added **View Repairer profile** to Reporter ticket cards when a Repairer is assigned.
- Added **View Reporter profile** to Repairer Assigned Jobs and Work History cards.
- Manager ticket cards also expose the assigned Repairer's profile when a Repairer is assigned.
- Preview fields: active full name, username, role, approved profile photo (with initials fallback) and account status.
- Email privacy rule: email is returned only to a Manager viewing a participant on a ticket. Reporter and Repairer previews do not return email addresses.
- Removed the assigned Repairer's email from the general ticket-list payload. The card's existing assigned-name display remains unchanged.
- Added a backend endpoint that validates ticket ID/participant ID and confirms the viewer's relationship to the specific ticket before returning profile data.
- Access rules: Manager can view the ticket's Reporter and currently assigned Repairer; Reporter can view the currently assigned Repairer on their own ticket; the currently assigned Repairer can view the Reporter on that ticket.
- Profile endpoint selects only approved public identity fields; password hashes and unrelated account details are not exposed.
- Added unit tests for ticket-participant access checks and role-based email serialization.

### Files changed

- `server/routes/tickets.js`
- `server/utils/ticketProfileAccess.js` (new)
- `server/utils/ticketProfileAccess.test.js` (new; 12 tests)
- `client/src/components/TicketParticipantProfile.jsx` (new)
- `client/src/pages/TicketsPage.jsx`
- `client/src/pages/RepairerPage.jsx`
- `client/src/pages/RepairerHistoryPage.jsx`
- `client/src/App.css`

### Verification performed

- The user ran `npm --prefix server test`: **50 passed, 0 failed**.
- The user ran `npm --prefix client run build`: **49 modules transformed; build succeeded**.
- The user ran `node --check server/routes/tickets.js` and `node --check server/utils/ticketProfileAccess.js`; both completed without syntax errors.
- The local frontend and backend were started after the user added the current IP to MongoDB Atlas Network Access. A failed API fetch was traced to Atlas connectivity and cleared after the user confirmed the connection.

### Browser verification still pending

- In the isolated local environment, verify the profile buttons and correct participant profiles for Manager, Reporter and Repairer; confirm Manager-only email visibility, unauthorized-access rejection, modal closing and mobile layout.
- No ticket, user or facility database records were changed by the Phase 4 implementation. No production deployment or `main` branch changes were made.

## Phase 6 — Reports and exports: ticket event foundation (11 December 2026)

### Implemented on `facilityfix-development`

Added:
- `server/models/TicketEvent.js` — append-only ticket event schema with event-type validation, actor identity/name/role snapshots, ticket-number snapshot, previous/new values, occurrence time, unique event key and query indexes.
- `server/models/TicketEvent.test.js` — model validation tests for required snapshots, supported event types/roles, assignment snapshots, status/priority/location review values and timestamp validation.
- `server/services/ticketEvents.js` — creates server-derived event snapshots and persists the ticket mutation plus event records in a MongoDB transaction.
- `server/services/ticketEvents.test.js` — unit tests for event snapshot construction and actor/ticket validation.
- Updated `server/routes/tickets.js` to record events for ticket creation, initial assignment/reassignment, Repairer status changes, Manager resolution, priority changes and location review. Adding a reviewed location to the Facility catalogue is included in the same transaction as the ticket review and event.

### Verification still required

The GitHub implementation has not yet been run locally. After pulling the latest `facilityfix-development` branch:
1. Run `npm --prefix server test`.
2. Run `node --check server/models/TicketEvent.js`.
3. Run `node --check server/services/ticketEvents.js`.
4. Run `node --check server/routes/tickets.js`.
5. Verify the local development MongoDB deployment supports transactions (Atlas replica set) and exercise ticket creation, assignment/reassignment, status, priority and location review.
6. Confirm each successful mutation creates exactly one appropriate event and rejected/unchanged operations do not create events.

No historical backfill has been performed. Existing tickets will not have earlier lifecycle events unless a separate, explicitly designed migration/backfill is approved. Reports must distinguish unavailable pre-implementation history from recorded event history. No production data, production configuration, deployment or `main` branch was changed.


## Phase 6 — Reports API, workspace and exports

**Implementation added to `facilityfix-development`; local verification and browser checks are pending.**

### Backend changes
- Added `server/services/reports.js` for validated report filters, role-aware ticket scoping, ticket history serialization, monthly trends, location breakdowns, repairer workload aggregation and CSV output.
- Added `server/routes/reports.js` with authenticated `GET /api/reports` and `GET /api/reports/export.csv`.
- Mounted the Reports router in `server/server.js`.
- Manager can generate facility-wide reports and filter by registered Reporter or Repairer. Reporter report access is scoped to their own tickets. Repairer report access is scoped to tickets they currently hold or that appear in their own persisted historical assignment events.
- Filters are scoped to the selected report: ticket history supports date, status, current user-facing urgency, Reporter and Repairer; maintenance trends use the date range; repairer workload supports a Repairer selection; location reports support floor and space.
- Legacy stored urgency values are included under their current user-facing labels. Priority is deliberately excluded from Reports until the Manager can set or change it through the site; its existing model/API support is preserved without presenting an unusable filter.
- Exports use the same filtered, role-scoped data as the report view. CSV cells beginning with spreadsheet formula characters are neutralized.
- Each report request returns at most 5,000 matching ticket records and includes total/returned/truncated metadata.

### Frontend changes
- Added `client/src/pages/ReportsPage.jsx`.
- Added the `/reports` route and Reports navigation link for all three roles.
- Manager report categories: Ticket history, Maintenance trends, Repairer workload and Location reports.
- Reporter and Repairer receive their own ticket-history view.
- Added report filters, activity history, CSV export and browser Print / Save PDF support.
- Added responsive report layout and print-specific styling to `client/src/App.css`.
- Manager Reporter-list API now includes the registered user ID so individual Reporter report filtering uses the same ID stored on tickets.

### Historical event coverage
- Added the `ticket_edited` event type.
- Reporter edits to eligible unassigned Submitted tickets now save previous/new location snapshots, description and urgency in the same transaction as the ticket edit.
- Existing pre-event tickets are not backfilled. Historical assignment/edit details are available only where corresponding events have been recorded. Existing ticket snapshots remain available for current ticket/location reporting.

### Pending verification
- Pull the latest development branch and run the full backend suite.
- Run Node syntax checks for the new report service/route and changed ticket route.
- Run the frontend production build.
- Test Manager/Reporter/Repairer report permissions and filters with approved accounts in the isolated development database.
- Verify CSV rows, CSV formula-safety, print-to-PDF output, and responsive rendering.
- Confirm reports with more than 5,000 matching tickets clearly show the truncation notice and can be narrowed with filters.

No production deployment, production data mutation, or `main` branch change was performed.


## Phase 7 — Settings integration checkpoint

**Existing Settings functionality reviewed; Reports shortcut added for all roles.**

- Confirmed the Settings page already provides account details, link to profile/email management, explicit sign-out, Light/Dark/System appearance, role-specific default start pages, Inbox default view, optional notification categories, automatic/manual read preferences and role-specific workspace shortcuts.
- Confirmed the backend `PATCH /api/profile/preferences` validates role-specific default workspaces and supported appearance/Inbox values before saving them to the signed-in account.
- Added a Reports shortcut to Manager, Reporter and Repairer Settings shortcut lists.
- The Settings implementation and preference persistence still require live interaction checks for all roles and desktop/mobile layouts. No unsupported preference fields or new role permissions were introduced.

## Phase 8 — 30-minute inactivity session security: first implementation

**Server-enforced per-device session architecture and client warning added to `facilityfix-development`; local tests/build and browser verification are pending.**

### Backend
- Added `server/constants/session.js` with a 30-minute idle duration and two-minute warning threshold.
- Added `server/models/Session.js` with a unique per-login session ID, owning user, token-version snapshot, last genuine activity, idle expiry and revocation state. Expired session documents have a TTL cleanup index; the API also checks the expiry timestamp directly and does not rely on TTL cleanup timing.
- Login now creates a separate Session record for the browser/device and includes its session ID (`sid`) in the JWT.
- Protected APIs validate both the existing account token version and the matching non-revoked, non-expired Session record.
- Added authenticated `POST /api/auth/session/activity`. It extends only the calling browser/device session by 30 minutes.
- Background API traffic does not update session activity. Explicit activity reporting is handled by the frontend hook.
- Explicit account sign-out retains the existing account-wide token-version revocation and marks all of the user's active Session records revoked. Idle expiry is per-session and does not increment the account-wide token version, so an idle browser cannot sign out another active device.

### Frontend
- Added `client/src/hooks/useIdleSession.js` to report pointer, keyboard, touch and wheel activity to the session activity endpoint, with a small request throttle.
- The hook tracks the server-confirmed absolute expiry, rechecks it on tab visibility changes and on a one-second elapsed-time check, and shares the latest session deadline between tabs using a session-specific browser-storage key.
- At two minutes before expiry, the app displays a Stay signed in warning. At 30 minutes without recorded activity, the local session is cleared. Backend validation independently rejects requests after expiry.
- The warning is styled for desktop and mobile.
- Login now passes the new session metadata to the application and stores the session ID/deadline for the current browser session.

### Rollout note
- Existing JWTs created before per-device session IDs do not contain a `sid`; after this change is pulled and the backend restarted, users with those older tokens will need to sign in once to receive a session record. No account, ticket or facility data is removed by this change.
- No production deployment, production data mutation or `main` branch change was performed.

### Verification still required
- Run the full backend test suite, including the new Session model tests.
- Run syntax checks for the Session model, authentication route and authentication middleware.
- Run the frontend production build.
- Verify login creates a session, genuine interaction renews it, passive background polling does not, 28-minute warning appears, 30-minute expiry is enforced by the server, and a different active device remains signed in.
- Test tab sleep/resume and mobile touch/scroll activity.


## Phase 10 — Security, data integrity and audit: first implementation checkpoint

**Implemented on facilityfix-development; automated tests, local syntax checks, build and browser verification are pending.**

### Facility configuration audit trail
- Added FacilityAuditEvent with Manager identity snapshots, action/target details, timestamps, and before/after change values.
- Added a transactional service that saves a facility configuration change and its audit event together. If either write fails, the transaction aborts rather than leaving an unaudited successful configuration change.
- Recorded facility creation and edits; floor addition, reordering, renaming and archiving; custom space-type addition, renaming and archiving; single/bulk space additions; space edits/moves and archiving; and facility setup completion.
- Added a Manager-only, paginated GET /api/facility/audit endpoint. The endpoint validates page size and cursor ownership against the current facility.
- Added a Manager-only audit history section to Facility Information. It shows the action, target, Manager and timestamp, with expandable before/after details and pagination.
- No audit deletion or mutation endpoint was added.

### Security controls confirmed by source review
- /api/facility applies authentication to the router; every facility mutation is Manager-only.
- /api/manager applies authentication and Manager-role authorization at the router level.
- /api/manager/access-requests applies authentication and Manager-role authorization at the router level.
- Ticket conversation, ticket participant-profile and ticket ownership checks are present in their respective route/service layers.
- Upload middleware restricts files to JPG/PNG/WebP, enforces a 5 MB limit and verifies the uploaded file signature before the route receives it.
- Existing CORS allow-list, Helmet security headers and API/route rate limits remain in place.

### Verification still required
- Pull the development branch and run the backend test suite, including FacilityAuditEvent.test.js.
- Run syntax checks for server/models/FacilityAuditEvent.js, server/services/facilityAudit.js and server/routes/facility.js.
- Build the frontend and check Manager-only audit history in Facility Information.
- Exercise representative facility changes in the local Atlas database and confirm each has exactly one audit entry; confirm rejected/no-op changes do not create entries.
- Verify Reporter and Repairer requests to GET /api/facility/audit are denied.
- This is a partial Phase 10 checkpoint, not sign-off for the full security review. No production deployment, production data mutation or main branch change was performed.

### Phase 10 — Manager access administration audit extension

**Implemented on `facilityfix-development`; local automated verification and browser checks are pending.**

- Extended the existing Manager-only Facility audit history to record Reporter and Repairer authorization creation, name updates, reactivation and revocation.
- Added audit entries for Reporter access-request approval and rejection.
- Manager account-access changes and their audit records are committed together in a MongoDB transaction. A failed audit write therefore prevents the related access change from being committed.
- Revocation and reactivation keep the existing token-version invalidation behaviour; token invalidation is included in the same transaction as the authorization change.
- Audit entries record the Manager, target name, action, access/request status and relevant name changes. Email addresses, passwords, password hashes, session tokens and verification tokens are not copied into the audit history.
- The Facility Information audit section now identifies both facility-configuration and account-access activity.

**Verification required after pulling:**
1. Run `npm --prefix server test`.
2. Run syntax checks for `server/models/FacilityAuditEvent.js`, `server/services/facilityAudit.js`, `server/routes/manager.js` and `server/routes/accessRequests.js`.
3. Run `npm --prefix client run build`.
4. In the local environment, authorize, rename, revoke and reactivate a test Reporter and Repairer; approve and reject test Reporter access requests; confirm each successful change creates exactly one matching audit record.
5. Confirm Reporter and Repairer cannot retrieve the Manager-only audit history.
6. Do not run mutating checks against production or switch the local database away from the established `test` database without explicit agreement.

No production deployment, production data mutation or `main` branch change was performed.


### Phase 10 — Manager profile-photo decision integrity and audit extension

**Implemented on `facilityfix-development`; local verification is pending.**

- Manager profile-photo approval and rejection now re-read the pending request and linked Reporter/Repairer inside a MongoDB transaction.
- On approval, the user's active profile photo, the request's reviewed status and the Manager audit event commit together. On rejection, the request status and audit event commit together while the user's existing active photo remains unchanged.
- The audit event records the Manager, the reviewed account's name, request ID, decision and relevant photo-state change. It does not store the image URL, Cloudinary public ID, email address or credentials.
- Concurrent decisions cannot both successfully process the same pending request; the request is conditionally fetched by both its ID and pending status inside the transaction.
- Cloudinary cleanup and the in-app notification run after the database commit. A cleanup or notification failure does not undo a completed decision or turn a committed decision into a misleading failed response.
- Added model validation tests for profile-photo approval and rejection audit actions, and added labels to the Facility Information audit history.

**Verification required after pulling:**
1. Run `npm --prefix server test`.
2. Run `node --check server/routes/manager.js` and `node --check server/models/FacilityAuditEvent.js`.
3. Run `npm --prefix client run build`.
4. Open Manager → Facility Information and confirm the expanded audit history displays the new profile-photo decision labels.
5. Do not approve/reject existing users' pending requests just to test this change. A data-changing workflow check requires a dedicated disposable test account and explicit agreement.

No production deployment, production data mutation or `main` branch change was performed.


### Phase 10 — Profile identity consistency and transaction operation ordering

**Implemented on `facilityfix-development`; local verification is pending.**

- Profile name and username changes now re-read the signed-in account within a MongoDB transaction and save the identity changes together.
- When a Reporter or Repairer changes their name, the corresponding authorization record is updated in that same transaction. A failure cannot leave the account name and Manager authorization list out of sync.
- Username uniqueness is checked inside the transaction; the existing unique-index conflict response remains in place for concurrent updates.
- Replaced parallel database operations sharing one transaction session with sequential reads in the email-verification flow and Reporter access-request approval flow. Non-transactional parallel reads remain unchanged.

**Verification required after pulling:**
1. Run `npm --prefix server test`.
2. Run syntax checks for `server/routes/profile.js`, `server/routes/accessRequests.js` and `server/routes/manager.js`.
3. Run `npm --prefix client run build`.
4. Browser-check that profile name/username changes still display correctly and that the Profile and Manager authorization lists stay consistent. Do not change existing user records just to create test evidence.

No production deployment, production data mutation or `main` branch change was performed.


### Phase 10 — Repairer email-change decision audit and transaction hardening

**Implemented on `facilityfix-development`; local verification is pending.**

- Manager approval and rejection of a Repairer email-change request now re-read the pending request and linked Repairer inside a MongoDB transaction.
- The request stage/status update and Manager audit event commit atomically. Concurrent review attempts cannot both process the same pending request.
- The target email reservation checks are performed sequentially within the same transaction session before the request advances to verification.
- Verification email delivery occurs after the transaction. If delivery fails, the request is restored to the Manager approval queue in a second transaction and a separate audit event records the delivery failure. The Repairer's current active email is not changed by Manager approval; it remains active until successful verification.
- Notification failures are logged after the committed decision and do not return a false failure response.
- Audit entries record the Manager, Repairer name, request ID, approval/rejection or delivery-failure state transition. They do not store either email address, token, token hash or credential.
- Added model validation tests for approval, rejection and verification-delivery failure audit events; added labels to the Facility Information audit history.

**Verification required after pulling:**
1. Run `npm --prefix server test`.
2. Run `node --check server/routes/manager.js` and `node --check server/models/FacilityAuditEvent.js`.
3. Run `npm --prefix client run build`.
4. Confirm Manager → Facility Information renders the new email-change audit labels.
5. Do not approve/reject an existing Repairer's request merely to test this checkpoint; use only a dedicated disposable test request after explicit agreement.

No production deployment, production data mutation or `main` branch change was performed.


### Phase 10 — Authorized registration and post-commit notification integrity

**Implemented on `facilityfix-development`; local verification is pending.**

- Authorized Reporter and Repairer registration now re-reads the active role authorizations, checks existing accounts and consumes the selected authorization in one MongoDB transaction with User creation.
- The legacy immediate-registration path for unused pre-authorized Reporter records now uses the same atomic account-create/authorization-link pattern.
- Concurrent or repeated registration attempts are revalidated against the current authorization inside the transaction. A duplicate or already-consumed authorization returns a conflict rather than creating an unlinked account.
- A welcome notification failure no longer changes a successfully committed registration into an HTTP failure response.
- Reporter access-request submission and Manager approval now treat notification delivery as a post-commit side effect. A notification failure is logged but does not incorrectly tell the client that the already-saved request/account creation failed.
- The access request approval transaction still creates the Reporter account, links its authorization, removes the stored request password hash and records the Manager audit event atomically.

**Verification required after pulling:**
1. Run `npm --prefix server test`.
2. Run `node --check server/routes/auth.js` and `node --check server/routes/accessRequests.js`.
3. Run `npm --prefix client run build`.
4. Browser-check the registration screens and status messages without creating or consuming registrations using existing accounts. State-changing registration tests require a dedicated disposable test identity and explicit agreement.

No production deployment, production data mutation or `main` branch change was performed.

### Phase 10 — Inactivity warning, activity detection and session extension correction

**Implemented on `facilityfix-development`; local verification is pending.**

- The inactivity warning now shows a live `MM:SS` countdown based on the server-confirmed session expiry instead of a static “two minutes” message.
- The client now detects pointer movement, pointer interaction, keyboard input, touch movement, scrolling and tab focus/return. Activity requests remain throttled so pointer movement does not flood the API.
- Login and session-activity responses now include a server timestamp. The client uses the measured server/client clock offset when calculating the warning and expiry, preventing a mismatched computer clock from making the prompt appear early.
- The “Stay signed in” action visibly enters an extending state, displays API/network errors and retries if an automatic activity request was already in flight and failed. The warning's own pointer/key events no longer race the explicit confirmation.
- Session extension remains server-authoritative: the existing 30-minute inactivity expiry and two-minute warning threshold are unchanged. A request rejected by the server ends the local session.
- A session ended in another tab is now reflected in the current tab.

**Verification required after pulling:**
1. Run `npm --prefix server test`.
2. Run `node --check server/routes/auth.js`.
3. Run `npm --prefix client run lint` and `npm --prefix client run build`.
4. In a signed-in local session, confirm normal pointer movement and keyboard/scroll activity keep the warning away. For a safe timing check, temporarily use a test-only shorter timeout in an isolated local test setup; do not alter production timeout settings or real account data.
5. When the warning appears, confirm the countdown visibly decreases and **Stay signed in** closes the warning only after the server confirms the extension. Confirm a failed request displays an actionable error.

No production deployment, production data mutation or `main` branch change was performed.

### Follow-up — React Hooks lint corrections

**Implemented on `facilityfix-development`; local lint/build verification is pending.**

- Removed the idle-session hook's synchronous state resets from its no-token effect path. Its returned UI state is now derived from whether a session is active.
- Preserved caught network errors as `Error.cause` when converting them into user-facing session-extension messages.
- Moved initial data-load kickoffs into scheduled asynchronous callbacks across the affected screens so effects do not synchronously trigger cascading state updates.
- Derived the Inbox's active view directly from the router URL and saved preference rather than mirroring route state in an effect.
- Moved the Messages panel's selected-thread ref synchronization into an effect after render.
- Removed an unused profile preview variable.
- Kept the React Hooks lint rules enabled; no blanket rule suppression or configuration weakening was introduced.

**Verification required after pulling:**
1. Run `npm run lint` from the `client` directory.
2. Run `npm --prefix server test`.
3. Run `npm --prefix client run build`.

No production deployment, production data mutation or `main` branch change was performed.


### Phase 10 — final security and data-integrity hardening

**Implemented on `facilityfix-development`; local verification is pending.**

- Hardened the shared API rate-limit key: only a cryptographically verified JWT with a valid device-session claim receives an independent per-session bucket. Invalid, expired and legacy bearer tokens fall back to the caller's IP bucket, closing the previous bypass where arbitrary token strings could create unlimited buckets.
- Made `FacilityAuditEvent` and `TicketEvent` append-only through their Mongoose models. Existing records reject document saves, query update/replace/delete operations and bulk writes. New events can still be created by the existing transaction/event services. This is application-layer protection; privileged direct database access remains outside the model boundary.
- Changed normal logout to revoke only the current browser/device session record. It no longer increments the account-wide token version or terminates other devices. Account-wide token-version invalidation remains available for access revocation and other security events.
- Session revocation now records `revokedAt` and moves that session's `idleExpiresAt` to the revocation time so MongoDB's TTL cleanup can remove the record promptly.
- Re-reviewed API route guards and data scoping for ticket ownership, current Repairer assignment, messaging participants, report scope, Manager administration, profile access and notification ownership. Rechecked the existing upload constraints: one image per request, 5 MB maximum, JPG/PNG/WebP MIME and signature validation, and authenticated role-gated upload routes.
- Added automated tests for rate-limit key selection, append-only facility/ticket events and per-device revocation.

**Verification required after pulling:**
1. Run `npm --prefix server test`.
2. Run `node --check server/middleware/security.js`, `node --check server/models/FacilityAuditEvent.js`, `node --check server/models/TicketEvent.js`, `node --check server/models/Session.js` and `node --check server/routes/auth.js`.
3. Run `npm --prefix client run lint` and `npm --prefix client run build`.
4. Confirm the tests pass before marking Phase 10 complete. Do not test revocation or access decisions by changing real users' authorization records, pending requests, profile photos or ticket data.

No production deployment, production data mutation or `main` branch change was performed.

### Approved feature slice — ticket decisions, Inbox reminder and notification sounds (12 December 2026)

**Implementation committed to facilityfix-development; fresh local automated and browser verification is pending. No production deployment or main branch change was made.**

**Ticket workflow**
- Extended the ticket schema with separate Rejected and Cancelled outcomes, closure reason/date/actor metadata and a permanent hasBeenAssigned marker.
- Added backend-enforced Reporter cancellation, Manager rejection, Manager assignment cancellation and exceptional In-Progress stop-work actions. Each action requires a non-empty reason (maximum 1,000 characters) and checks the role, ticket owner and allowed workflow stage server-side.
- Added append-only history event types for Reporter cancellation, Manager rejection, assignment cancellation and stopped work.
- Reporter cancellation and Manager rejection are restricted to Submitted tickets that have never been assigned. A Manager-cancelled pre-work assignment returns to the unassigned Submitted queue, but does not restore Reporter edit/cancel permissions and cannot later be rejected.
- Manager stop-work changes an assigned In-Progress ticket to Cancelled. Reporter and Repairer are notified. Manager assignment cancellation notifies both the Reporter and former Repairer; old message/assignment alerts for the former assignee are cleared.
- Reporter/Manager ticket lists include Rejected and Cancelled filters and show closure reason/date. Repairer work history includes Manager-stopped jobs. Reports accept the new statuses, exclude Rejected/Cancelled from active unresolved counts and include cancelled assignments in historical Repairer workload reporting.
- Decision notifications use a required category so optional ticket-update preferences cannot suppress them. Users may still turn off the sound.

**Inbox and sound**
- Added an animated Inbox menu reminder for unread notification records and unread chat conversations across all three roles, with a combined badge that avoids counting chat-message notification records twice.
- Added an account-level sound preference in Settings, enabled by default.
- Added current-session notification detection with a 10-second polling interval, silent login baseline for old unread items, one subtle in-app chime for new unread events, and suppression when the user is already viewing the exact incoming conversation.
- Browser audio is unlocked on a real user gesture. The feature does not claim closed-app or operating-system push alerts.

**Verification required after pulling**
1. Run npm --prefix server test.
2. Run npm --prefix client run lint and npm --prefix client run build.
3. Run node --check on the changed backend files.
4. In a local development session, verify each permitted and forbidden ticket action using disposable/test records only. Verify reasons, immutable history, Inbox notices for both parties, and that assignment cancellation does not restore Reporter rights.
5. Verify unread-message reminders for each role, silent old unread items on login, sound on a new event from another page, no sound in the exact open conversation, and sound OFF in Settings.
6. Keep tests isolated. Do not mutate existing real Reporter/Repairer authorisations, live ticket records or production data merely to test these new flows.

Do not mark the feature slice or Phase 10 locally verified until the new server tests, lint, build, syntax checks and the described browser checks have actually passed.

## Post-demo UX redesign — 14 December 2026

The seven-phase redesign sequence is recorded in `IMPLEMENTATION_PLAN.md`. This work remains on `facilityfix-development`; no `main` change, production data mutation or production deployment has been made.

### Phase 1 implementation checkpoint

Implemented on `facilityfix-development`; local verification is pending.

- The responsive role-specific mobile bottom navigation and More sheet were added earlier in commit `1c7e0203b25d689d059e097b2b875af194886519`.
- Added a shared animated sign-out confirmation using the existing `ConfirmationModal`. Desktop sidebar, mobile More menu and Settings now route through the same confirmation flow. The confirm action shows a pending state, revokes the current device session through the existing logout endpoint, clears the local session, and displays a success notice when revocation is confirmed. If the server cannot confirm revocation, the existing warning remains visible.
- Removed the manual page Refresh controls from Tickets, Manager overview/Reporter management/Repairer management, Repairer jobs, Reports, Announcements, Facility Information audit history, profile-photo requests, email-change requests and Reporter access requests.
- Preserved distinct actions that are not page refreshes: ticket “View all”, report “Clear filters”, Inbox pagination, request-status recheck and retry actions shown after load failures.
- The current repository audit found 29 native `<select>` fields across the ticket, Manager, Reporter, Reports, Settings, Announcements, Facility Information, Facility Setup and facility-location selector screens. No replacement component has been committed yet; universal replacement is scheduled in Phase 5.
- The exact Saturday-approved FacilityFix logo asset was not found in the development branch's image assets or the searched Library files. Do not substitute the Vite favicon or a generic “F” monogram. The mobile header logo insertion remains blocked until the approved asset is supplied or added to the repository.

### Verification still required

- Pull the latest `facilityfix-development` branch locally, run the frontend lint/build and backend tests, then inspect the sign-out dialog and all role-specific navigation on desktop and mobile.
- Confirm the manual Refresh controls are absent while pagination, clear/reset, view-all and error-recovery actions still work.
- Verify that logout revokes only the current device session and that the success/warning messages are correct.
- Automatic background revalidation is not yet complete. Existing page-entry/action-triggered loading is retained; implement and verify the agreed resource-specific background refresh policy before Phase 1 is signed off.
- Do not mark Phase 1 complete until the approved mobile logo asset is integrated and local/browser verification passes.

No production deployment or change to `main` was made by this checkpoint.


### Phase 1 brand asset follow-up — 14 December 2026

**Correction to the preceding checkpoint:** the approved FacilityFix brand mark was located on the live site at `https://facilityfix-app.vercel.app/favicon.svg`. The exact 48×48 SVG (orange rounded-square tile with the house mark) has now been copied into `client/public/favicon.svg` on `facilityfix-development`. The mobile workspace header now renders this same asset at the far left, beside the page title; the user's avatar remains at the far right. The SVG's orange tile is part of the asset itself, so no separate white background is added.

- Brand asset commit: `6f7d01d6eb2005283ef3d7944da4fa73de0fdafb`.
- Mobile header markup commit: `977156250e9d6fb38e9b2a2c2e5db82a39fa27a9`.
- Mobile header styling commit: `bae3d1211c0071c8502484267e1e968882af7614`.
- Source: existing deployed main-site asset, read-only. No production source, deployment or configuration was modified.

The asset and markup have been committed. Confirm the newest Vercel preview build and perform local mobile/desktop visual checks before signing off Phase 1.


- Follow-up brand consistency update: the same live `/favicon.svg` house mark now replaces the old “F” monogram in the desktop sidebar, Facility Setup header and public header as well as the mobile workspace header. Commit: `7084e4fa6242dcd5b9b309cf39f8f562d37c2d61`. Vercel preview build for this code commit completed successfully (READY); the bundle-size warning remains.


## Phase 5 — Universal FacilityFix dropdown replacement (14 December 2026)

**Implemented on `facilityfix-development`; local interaction verification is pending.**

- Added reusable `client/src/components/FacilitySelect.jsx`.
- Replaced all **29** audited browser-native `<select>` controls across Tickets, Manager, Reporter, Reports, Settings, Announcements, Facility Information, Facility Setup and the shared Facility Location Selector.
- A repository-wide scan of all 29 frontend JSX/TSX files found **zero remaining native `<select>` elements**.
- The custom control keeps the existing controlled `value` / `onChange` shape and supplies `event.target.value` and `event.target.name` for existing handlers. Named fields are still included in form submissions.
- Preserved required-field validation through an off-screen validation input that focuses the custom control and opens its options when validation fails.
- Added FacilityFix theme-aware styling, selected-option indicators, outside-click closing, Escape, arrow-key navigation, Home/End, Enter/Space selection, type-ahead, and closing when keyboard focus moves away.
- No third-party dependency was added.

### Verification

- Vercel development preview for commit `dc3f8085632427b1bcac8f21599fc5acad9f1715` completed with state **READY**. Vite transformed 55 modules and completed the production build successfully. The existing bundle-size warning remains.
- The subsequent keyboard-focus-close refinement is committed separately; verify the latest preview build before sign-off.
- Vercel's build runs `vite build`, not the separate ESLint script. The local `npm run lint` and browser interaction checks have not yet been run.
- After pulling, test all select-bearing forms and filters with mouse, touch and keyboard; verify required validation, option values in form submissions, dark mode, disabled states and long option lists.
- Do not mark this feature complete until local lint and the interaction checks pass.

No `main` branch, production data or production deployment was changed.



### Phase 1 — User sign-off (14 December 2026)

**Phase 1 accepted as working by the developer.** The developer confirmed that the current app-shell/navigation experience is working, including the mobile/desktop navigation, approved brand mark, removal of manual Refresh controls and shared sign-out flow. This confirmation supersedes the earlier pending-browser-verification notes in the initial Phase 1 checkpoint. Continue to preserve the no-manual-refresh rule and existing automatic data updates.

### Phase 2 — Authentication and onboarding greeting implementation (14 December 2026)

**First implementation checkpoint committed to `facilityfix-development`; local lint and browser verification are pending.**

- Added a shared `DashboardGreeting` component for Manager, Reporter and Repairer dashboard overviews.
- The greeting uses the signed-in user's first name and local browser time: Good morning (05:00–11:59), Good afternoon (12:00–16:59), and Good evening (17:00–04:59).
- The greeting rechecks periodically and when the browser tab regains focus or visibility, so it does not remain stuck in an earlier time period.
- Passed the authenticated user profile to the relevant dashboard components; no additional API request or database change is required.
- Registration success messages now address the applicant by first name. Immediately registered accounts are welcomed to FacilityFix; pending Reporter requests are clearly described as awaiting Manager approval.
- The shared sign-out confirmation and current-device session revocation already existed and were confirmed working by the developer; they were not rebuilt.

**Verification required after pulling:**
1. Run `npm run lint` from `client`.
2. Sign in as Manager, Reporter and Repairer; confirm each dashboard displays the correct first name and time-of-day greeting.
3. Check the time boundaries: 05:00, 12:00 and 17:00 local browser time. Confirm the greeting updates after the tab regains focus.
4. Use a disposable test identity to verify the personalized Repairer registration message and Reporter pending-request message. Do not create or consume registrations for existing real users just to test copy.
5. Confirm the shared sign-out confirmation still works for all roles; do not change the existing session-revocation implementation.

No `main` branch change, production data mutation or production deployment was made.

### Deferred work — Phase 5 management-list search

The additional management-list search/filter implementation was moved to the separate `facilityfix-phase5-management-search-hold` branch to preserve it without advancing the active phase sequence. It is not part of the current `facilityfix-development` checkpoint. Return to it only when the roadmap reaches Phase 5.

### Phase 2 — personalised returning-user welcome (14 December 2026)

- Added a one-time “Welcome back, [First Name]!” notice after successful authentication for Manager, Reporter and Repairer.
- The notice is displayed inside the workspace, automatically dismisses after five seconds and is not replayed when an already-authenticated session is refreshed.
- Kept the time-aware dashboard greeting separate; it continues to show “Good morning/afternoon/evening, [First Name]!”.
- The welcome notice and greeting are implemented on `facilityfix-development`. Local lint and role-by-role browser verification remain required.
- No authentication API, database, production deployment or `main` branch change was made.

### Phase 3 — Manager dashboard checkpoint (14 December 2026)

**First implementation checkpoint committed to `facilityfix-development`; local lint, build and desktop/mobile browser verification are pending.**

- Reordered the Manager overview metrics around operational work: awaiting assignment, in progress, awaiting resolution, urgent active, total tickets and resolved tickets.
- Kept Reporter/Repairer access statistics as a secondary row.
- Added an Urgent and high-priority tickets panel. It includes only active workflow statuses (Submitted, In Progress and Work Completed), recognises the legacy urgent label, ranks urgency before priority and then older tickets, and shows no more than five records with a link to the Manager ticket list.
- Preserved the separate unassigned queue and its View all destination; clarified that it contains new submissions waiting for a Repairer assignment.
- Added responsive styling and dark-theme treatments for the new Manager-only overview elements.
- No ticket API, workflow permission, database, Reports page, `main` branch or production deployment was changed.

**Verification after pulling:** run `npm run lint` and `npm run build` in `client`; inspect the Manager Overview with and without urgent/high-priority active tickets, confirm Resolved/Rejected/Cancelled records do not appear in the attention panel, and review desktop, mobile and dark-mode layouts.


## Post-demo UX Phase 4 — Tickets and permissions (14 December 2026)

### Implemented checkpoint — first batch

- Added a Reporter-only, read-only facility-wide maintenance board at `GET /api/tickets/facility-board` and the Reporter workspace route `/report/board`.
- Kept `My Tickets` personal and unchanged as the place where the Reporter can edit or cancel their own eligible Submitted tickets.
- The facility board includes ticket reference, location, issue description, urgency, status, creation/update dates, and the reporting person's name. It identifies the signed-in Reporter's own reports.
- The board API uses a server-side allowlist serializer. It does not return Reporter email, profile data, ticket photos, assignment details/notes, closure reasons, or conversation data. The endpoint is Reporter-role protected.
- Existing ticket edit/cancel, assignment, status-transition, participant-profile and conversation permissions have not been broadened by the board.
- Added unit tests for the Reporter board serializer's field allowlist, own-ticket marker, legacy/missing Reporter handling and name-only identity exposure.
- Added search and urgency controls to Manager New & Unassigned Tickets, Manager All Tickets, Reporter My Tickets, Repairer Assigned Jobs and Repairer Work History. Existing status filters remain. The Reporter Facility Board has status, urgency and search filters as well.
- Search fields are limited to information available to each role. The filters are local to the currently permitted ticket set; they do not broaden API access.
- Added a responsive 12px gap between the Reporter's Edit Ticket and Cancel Ticket card actions.

### Approved next slice — Reporter ticket progress tracking (planned, not implemented)

- Add a compact horizontal progress tracker to each Reporter's own ticket card in **My Tickets**. It should show the completed stages, current stage and upcoming stages at a glance.
- Selecting the Reporter's own ticket opens a dedicated ticket-details view with a full vertical timeline. The timeline uses checkmarks for completed milestones, a clear highlighted current milestone, muted upcoming milestones, concise explanations and real timestamps.
- Keep the card tracker and detailed timeline driven by the same status/history data so they cannot disagree.
- Planned successful workflow milestones: Submitted → Repairer assigned → In Progress → Work Completed → Resolved. Preserve the distinction between the Repairer's Work Completed action and the Manager's final Resolved confirmation.
- Before displaying assignment or transition timestamps, inspect the ticket schema and existing update flow. Do not invent dates; add durable ticket-history events if the current data does not record the required milestones.
- Rejected and Cancelled tickets need their own clear terminal outcome presentation, rather than being shown as if they are still progressing toward resolution.
- Keep this full tracker limited to the signed-in Reporter's own tickets. Other Reporters' tickets on the Facility Board remain read-only with the already-approved limited information.
- Design direction: lively but restrained use of the app's orange accent for the active step, green checkmarks for completed steps, and neutral muted styling for upcoming steps. The horizontal card version must remain usable on mobile.

### Verification required

1. Run `npm --prefix server test` to execute the new Reporter-board privacy tests with the existing backend test suite.
2. Run `npm --prefix client run lint` and `npm --prefix client run build`.
3. Verify the Reporter Facility Board displays reports from multiple Reporter test accounts, showing only the Reporter name for other people's tickets.
4. Confirm the board has no Edit, Cancel, assignment or conversation actions for another Reporter's ticket.
5. Confirm My Tickets remains limited to the signed-in Reporter's own records and that existing edit/cancel eligibility remains unchanged.
6. Test search and urgency/status filters on Manager, Reporter and Repairer ticket lists, including no-match and clear-search states.
7. Repeat key checks on mobile and in Light/Dark appearance.

The frontend Vercel preview build passed for the latest development checkpoint `7f756a0` and the preview responds with HTTP 200. The backend route and serializer files passed JavaScript syntax parsing, and the serializer allowlist was exercised against a sample record. The full server test suite, frontend lint, local build and manual role-by-role browser verification still need to be run by the user after pulling. No production data, `main` branch, or live deployment target was changed.
