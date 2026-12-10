# FacilityFix Implementation Notes

## Current architecture

### Frontend
- Location: `client/`
- React 19, Vite 8, React Router 7.
- App shell and role-based navigation are in `client/src/App.jsx`.
- API URLs are centralised in `client/src/config/api.js` and use `VITE_API_URL` with a localhost fallback.
- Vercel SPA rewrites are configured in `client/vercel.json`.
- Dashboard content is split into page components. Route changes can unmount one page and mount another, so page-level effects may fetch again.

### Backend
- Location: `server/`
- Express 5 and Mongoose 9.
- Main server: `server/server.js`.
- Models: `server/models/`.
- Authentication and role middleware: `server/middleware/auth.js`.
- Cloudinary integration: `server/config/cloudinary.js` and upload middleware.
- API routes are mounted from `server/routes/`.

## Authentication facts observed

- `User` currently stores `name`, `email`, `passwordHash`, `role` and `isActive`.
- `passwordHash` is excluded from normal queries (`select: false`).
- Login signs JWTs with an 8-hour expiry.
- `requireAuth` verifies the JWT, loads the user, checks active account state, and checks active Reporter/Repairer authorisation records.
- The inspected auth router exposes login, registration/request and `/me`; it does not expose a logout endpoint.
- Client logout clears `facilityfix_token` and `facilityfix_user` from `sessionStorage`, then resets React state. This does not invalidate a copied/still-valid JWT on the server.

### Future logout design consideration

Evaluate a token-version/session-version field on the user or a persisted session/revocation model. A user-version approach can invalidate all existing tokens on logout/password change; a per-session record permits single-session logout but adds database writes/lookups. Choose after weighing expected behaviour and implementation complexity. Keep JWT expiry and role authorisation checks.

## Ticket facts observed

- Status values: `Submitted`, `In Progress`, `Work Completed`, `Resolved`.
- Manager can assign/reassign a repairer while a ticket is still `Submitted`.
- Assignment is validated against an active RepairerAuthorization and active repairer User.
- Repairer can acknowledge a new assignment.
- The `/api/tickets/:id/manage` endpoint is protected by `requireRole("manager")` and currently handles sequential status and priority updates.
- The backend requires an assigned repairer before moving beyond `Submitted`.
- The ticket list is role-filtered: reporter sees own tickets, repairer sees assigned tickets, manager sees all tickets.
- Reporter responses exclude private assignment notes and assignment-notification fields.
- Ticket photo upload currently supports JPG/JPEG/PNG/WebP and uses Cloudinary folder `facilityfix/tickets`.

### Required future workflow change

Do not simply expose the manager's existing endpoint to repairers. Add a separate narrowly scoped repairer status action or equivalent backend policy that verifies the current user is the assigned repairer and permits only the agreed transitions to `In Progress` and `Work Completed`. Keep `Resolved` manager-only. Add tests for wrong role, wrong assignment, invalid transition and successful transition.

## Access-request observations

- Reporter access requests are stored separately from User accounts.
- Existing approval creates a reporter account using the password hash captured in the access request.
- `ReporterAccessRequests.jsx` is a manager-facing review interface with pending/approved/rejected tabs and polling.
- No reporter-facing request-status route/page was found in the audited App route list.
- There is an older `server/routes/reporterRequests.js` file. The server mounts `accessRequests.js`; verify references before deciding whether the older file can be removed. Do not delete it during initial phases.

## Data refresh observations

- Several page components fetch on mount.
- Manager page fetches reporters, repairers and tickets on entry, then refreshes on an interval.
- Repairer assigned jobs page fetches on entry and refreshes periodically.
- Tickets page fetches when mounted.
- TanStack Query/React Query is not currently a frontend dependency.

### Future caching consideration

A query cache (for example TanStack Query) may simplify query reuse, background revalidation and mutation invalidation. Before adding it, map existing fetch calls and mutation flows, then migrate incrementally. Avoid duplicate sources of truth or retaining stale data after logout/user changes.

## Build and test facts

- Client scripts: `dev`, `build`, `lint`, `preview`.
- Server scripts: `dev`, `start`, and a placeholder `test` script that currently exits with an error.
- No automated test suite was identified in the repository tree during this audit.
- Do not say builds or tests passed until commands have actually been run.

## Documentation discrepancy

The root `README.md` is behind the code. It still describes repairer assignment, manager priority/status workflow, photo uploads and deployment as planned or incomplete, whereas current source includes several of these. Update it only after validating behaviour locally, and distinguish implemented, partially implemented and planned features.

## User-approved profile rules

- Manager, Reporter and Repairer can freely update their own full name.
- All three can freely edit their own username, with backend uniqueness checks.
- Email changes require verification before activation; repairer changes additionally require manager approval.
- Manager can change their own picture without approval; Reporter/Repairer picture changes require manager approval.
- Keep the last approved picture active while a replacement is pending; a rejected replacement must not remove it.
- Active profile details should be consistent everywhere each user is displayed. Pending or unverified values must not appear as active values.

## Deployment and safety

- Frontend: Vercel at https://facilityfix-app.vercel.app.
- Backend: Render at https://facilityfix.onrender.com.
- Preserve production database and environment variables.
- Do not run account-creation scripts against production as part of routine development.
- Use local development configuration and test accounts for destructive workflow tests.
- Do not commit secrets or `.env` files.
- Do not push, merge or deploy without explicit developer approval.

## Ticket image zoom implementation

Implemented on `facilityfix-development` using shared component `client/src/components/ImagePreviewModal.jsx`.

- Replaced duplicated full-size photo preview markup in `ManagerPage.jsx`, `TicketsPage.jsx`, `RepairerPage.jsx` and `RepairerHistoryPage.jsx` with the shared component.
- Added styles in `client/src/App.css`.
- Controls: zoom out/in in 25% increments, bounded from 50% to 300%, current zoom percentage, and Reset to 100%.
- The image is fitted to a centred viewport at 100% and scales around its centre from 50% to 300%.
- Users can drag with a mouse or touch pointer to pan while zoomed in; panning is bounded to the image edges so the photo cannot be lost off-screen.
- Pointer capture keeps the drag active if the pointer moves beyond the image; drag animation is disabled while moving to avoid lag.
- Each newly opened ticket photo resets to 100% zoom.
- Controls wrap on narrow screens, and the viewport disables touch scrolling only while zoomed so touch dragging pans the image.
- Reporter new-ticket submission has no full-size ticket-photo modal; the reusable component is used on pages that open existing ticket photos.
- The shared viewer is integrated into Manager ticket views, Reporter ticket lists, Repairer assigned jobs and Repairer work history.
- The original ticket-card readability changes in `App.css` and the role-specific ticket pages are retained.
- Local build and desktop/mobile pointer-interaction checks are pending after this pan enhancement.

## Ticket card readability update

Implemented on `facilityfix-development`.

- Updated ticket metadata markup in `TicketsPage.jsx`, `ManagerPage.jsx`, `RepairerPage.jsx` and `RepairerHistoryPage.jsx`.
- Split urgency, priority and assignment metadata into labelled rows so labels and values have distinct visual emphasis.
- Reporter and manager ticket lists show the assigned repairer's name or the awaiting-assignment state.
- Repairer assigned-job and history cards identify the assignment as "You".
- Added clearer metadata panel spacing, stronger text contrast and a larger timestamp style in `App.css`.
- At narrow mobile widths, metadata rows stack vertically to avoid cramped content.
- Local browser verification is pending after pulling the latest development branch.


## Reporter request status implementation — Phase 2

Implemented on `facilityfix-development`; local verification remains pending.

### Frontend

- Added `client/src/pages/RequestStatusPage.jsx` at the public route `/request-status`.
- The user supplies the same email and password used for the Reporter access request.
- The page displays Pending, Approved or Rejected, plus submitted/reviewed dates when available.
- Approved requests display a Proceed to login link.
- Added links to the status page from Reporter registration and login.
- A new ordinary Reporter request links to the status page after submission. Existing immediate-registration and Repairer registration paths continue to link to login.

### Backend and credential handling

- Added `POST /api/auth/reporter-request-status` in `server/routes/auth.js`.
- The endpoint normalizes the email, validates the password input, and checks the newest request for that email.
- Pending/rejected requests are verified against the request's stored bcrypt hash.
- The manager approval handler removes the request's password hash after creating the Reporter account. For an approved request, the status endpoint therefore verifies the supplied password against the associated Reporter User's current password hash.
- The endpoint returns only the status and request timestamps. It does not return the request name, email, password hash or other account data.
- Incorrect credentials and a missing request receive the same generic verification response.
- Added the status endpoint to the existing registration rate limiter in `server/server.js`.

### Verification still required

- Run the frontend production build.
- Run backend syntax checks.
- Test pending, wrong-password, approved and rejected outcomes with test-only accounts.
- Confirm the existing manager approval/rejection queue remains functional.
- Do not test with real users or production data, and do not deploy this branch yet.


## Repairer authorisation and registration — code review checkpoint

The existing implementation was reviewed on `facilityfix-development` before beginning additional changes.

- Manager-only APIs in `server/routes/manager.js` list, create/update/reactivate and revoke RepairerAuthorization records.
- The manager UI in `ManagerPage.jsx` uses those APIs for Authorize Repairer, Revoke Access and Reactivate Access.
- Registration in `server/routes/auth.js` requires an active authorisation, exact normalized email match, and a name match after whitespace/case normalization. The server assigns the role from the authorisation record; the client cannot choose the role in the request body.
- A registered authorization cannot be used to create a second account because the existing User email and linked `registeredUser` are checked.
- `requireAuth` checks the active repairer authorization on each protected API request, and login checks it too. Revoking an authorization therefore blocks future protected requests even when an existing JWT has not expired. Reactivating the same authorization restores eligibility, subject to the User account remaining active.
- The code review did not identify a missing feature that requires an immediate rewrite. Next step is a manual end-to-end test using a separate test email; do not use real or production records.


## Phase 3 — ticket workflow ownership

Implemented on `facilityfix-development`; local verification pending.

### Repairer status endpoint

- Added `PATCH /api/tickets/:id/status` in `server/routes/tickets.js`.
- Route middleware requires authentication and the `repairer` role.
- The route checks that `ticket.assignedRepairer` is the current user's ID.
- Allowed payload values are only `In Progress` and `Work Completed`.
- The requested value must equal the next transition defined by the existing status progression.
- It cannot move a job to `Resolved`, skip a stage, or update a ticket assigned to another repairer.
- Added the matching button/action to the Repairer's active jobs UI. Work Completed tickets fall out of Active Jobs and appear in Work History through the existing status-based lists.

### Manager status endpoint

- The manager `PATCH /api/tickets/:id/manage` route now accepts a status update only to `Resolved`.
- Resolution is accepted only when the current status is `Work Completed` and the ticket has an assigned repairer.
- Manager priority updates remain available when the request supplies priority without status.
- The Manager ticket UI offers Mark as Resolved only for Work Completed tickets. Submitted and In Progress cards explain that the Repairer must advance the work.

## Phase 3 — server-enforced logout

Implemented on `facilityfix-development`; local verification pending.

- Added `tokenVersion` (Number, default 0) to the User model.
- Login signs JWTs with `sub` and the current `tokenVersion`.
- `requireAuth` compares the token claim with the current database User version before allowing a protected request.
- Legacy JWTs without a version are interpreted as version zero, preserving current sessions until a user signs out.
- Added authenticated `POST /api/auth/logout`; it increments `tokenVersion`, making all tokens issued with the prior version invalid.
- The shared client logout handler calls the endpoint for all three roles and clears local token/user storage even if the network is unavailable.
- If backend revocation cannot be confirmed, the app displays an explicit warning rather than implying the server token was revoked.
- This is account-wide session revocation. It deliberately invalidates all of that user's active sessions, not only the current browser.

### Security and test notes

- Revocation requires a database update at logout; do not test it against shared or production user records until database separation is confirmed.
- For safe end-to-end verification, use a dedicated test database and separate test accounts/tickets.


## Phase 4A — profile details and photo approval implementation

Implemented on `facilityfix-development`; local verification pending.

### User model

- `username` is optional for existing accounts, lowercase, trimmed, 3–24 characters at the API boundary, and protected by a sparse unique index so legacy accounts without a username can continue to exist.
- `profilePhotoUrl` stores the active approved photo URL.
- `profilePhotoPublicId` stores the corresponding Cloudinary public ID so replaced assets can be removed.
- Existing users are not forcibly assigned usernames or profile photos.

### Profile API

- New router: `server/routes/profile.js`, mounted at `/api/profile`.
- All routes require authentication.
- `GET /` returns only the current user's profile and their own pending photo request.
- `PATCH /` accepts the current user's own name and/or username; username uniqueness is checked before save and protected by the database unique index.
- Reporter and Repairer name updates synchronize their authorization record's name.
- `POST /photo` uses the existing 5 MB JPG/PNG/WebP upload middleware and Cloudinary configuration.
- Manager uploads become active immediately.
- Reporter and Repairer uploads create a `ProfilePhotoRequest`; users may have at most one pending request at a time.

### Manager review

- New model: `server/models/ProfilePhotoRequest.js`.
- A partial unique index permits only one request with `status: "pending"` per user while preserving approved/rejected history.
- Manager endpoints are in `server/routes/manager.js`:
  - `GET /profile-photo-requests`
  - `PATCH /profile-photo-requests/:id` with `decision: "approve" | "reject"`
- Approval updates the user's active photo and then cleans up the previous Cloudinary asset.
- Rejection leaves the active photo untouched and cleans up the rejected upload.
- The request queue returns only pending requests and basic account details needed for review.

### Frontend

- Shared page: `client/src/pages/ProfilePage.jsx`.
- Manager review page: `client/src/pages/ProfilePhotoRequestsPage.jsx`.
- Route: `/profile` for all three roles.
- Manager review route: `/manager/profile-photo-requests`.
- Sidebar and top-bar avatars use the active profile photo when available and retain initials as the fallback.
- The App session is updated after profile edits so the navigation identity refreshes immediately and persists in session storage.
- Email is currently read-only; do not present an unverified address as active.

### Phase 4B design dependency

No email delivery provider or sender configuration was found in the inspected server dependencies/configuration. Before implementing email changes, select/configure a provider and add a time-limited, single-use verification token flow. Repairer email changes must include Manager approval before the new address can be activated. Keep the current email active throughout the pending state.

### Verification and safety

- Client build, backend syntax checks and role-specific photo flows still need local testing after pulling.
- Cloudinary must be configured for photo tests.
- Use a separate test database and dedicated test accounts before creating usernames or profile photo requests. Do not run these mutation tests against shared or production records.


## Phase 4 — profiles and email changes

Implemented on `facilityfix-development`; local verification pending.

### User profile fields

- User now supports optional unique `username`, `profilePhotoUrl`, and `profilePhotoPublicId`.
- Login and `GET /api/auth/me` return username, active photo URL and account status with the standard user profile.
- Existing accounts may keep having no username or photo until they update their profiles.

### Name and username editing

- Authenticated `PATCH /api/profile` accepts the signed-in user's own name and/or username.
- Username is normalized to lowercase, 3–24 characters, and restricted to letters, numbers, dot, underscore and hyphen, with alphanumeric start/end.
- Username uniqueness is checked by the route and enforced with a sparse unique index.
- Reporter/Repairer name edits synchronize their linked authorization record.
- The App session cache updates immediately when the profile page saves. The signed-in profile is also refreshed from `/api/auth/me` every 60 seconds so other-session approvals/changes can be reflected without requiring a sign-out.

### Profile photos

- Profile uploads use the existing 5 MB JPG/PNG/WebP upload middleware and Cloudinary.
- Optional `CLOUDINARY_PROFILE_FOLDER` selects a separate folder for development uploads; production can retain the default `facilityfix/profiles`.
- Manager changes are active immediately.
- Reporter/Repairer changes are requests in `ProfilePhotoRequest`; only one pending request per account is allowed.
- Manager approval updates the active photo then cleans up the prior asset. Rejection cleans up only the pending replacement.
- Manager-only endpoints are `GET /api/manager/profile-photo-requests` and `PATCH /api/manager/profile-photo-requests/:id`.

### Email change workflow

- Model: `server/models/EmailChangeRequest.js`.
- Service: `server/services/email.js`, which calls Resend's `POST /emails` REST endpoint using Node's built-in `fetch`. The official Resend Node documentation describes API-key setup, sender identity and message fields: https://resend.com/nodejs
- The sender requires `RESEND_API_KEY` and `EMAIL_FROM`. No API key or sender address is included in source control.
- Optional environment `CLIENT_URL` controls the verification URL host. Local development should use the Vite origin, and Render should use the deployed Vercel origin.
- Authenticated request endpoint: `POST /api/profile/email-change`.
- Public confirmation endpoint: `POST /api/profile/verify-email`. The raw token is never stored; a SHA-256 hash is stored and expires after 30 minutes.
- Manager/Reporter requests start at the verification stage and send to the proposed inbox.
- Repairer requests start at Manager approval. Manager endpoints `GET /api/manager/email-change-requests` and `PATCH /api/manager/email-change-requests/:id` handle approval/rejection. Approval sends the verification email.
- The email in User and the linked ReporterAuthorization/RepairerAuthorization record changes together in a MongoDB transaction only after valid verification. The existing current email remains usable before that point.
- The verification link opens a page with an explicit confirmation button; merely opening a link does not change the account.
- If email delivery is unavailable, Manager/Reporter requests are not left as pending verification records; Repairer approval is rolled back to the approval stage.

### Environment configuration to be completed manually

Local `server/.env` (do not commit):
- `RESEND_API_KEY`
- `EMAIL_FROM`
- `CLIENT_URL=http://localhost:5173`
- `CLOUDINARY_PROFILE_FOLDER=facilityfix/dev-profiles` (optional but recommended)

Render environment:
- `RESEND_API_KEY`
- `EMAIL_FROM` using a sender identity/domain verified with the email provider
- `CLIENT_URL=https://facilityfix-app.vercel.app`
- Keep the existing production Cloudinary folder setting/default.

Resend requires a valid sending identity/domain for production sending. The provider's current setup instructions are at https://resend.com/nodejs. Configure secrets only in each service's environment settings, never in GitHub or the source files.

### Verification status and safety

- No local build, syntax checks, email delivery, photo upload or mutating database test has yet been performed for Phase 4.
- Use a dedicated development database and test accounts before changing usernames, emails or photos. A cluster may host multiple distinct databases, but this must be confirmed.
- Profile-photo uploads should use the development Cloudinary folder locally.
- Do not deploy before local build, syntax and end-to-end checks pass.


### Profile feedback and photo editing update

- The shared `ProfilePage` uses toast notifications for successful and failed personal-detail saves, email-change requests, and photo uploads across Manager, Reporter and Repairer.
- The photo flow now displays a square crop editor before upload. The user can drag to reposition, zoom from 100% to 300%, or reset; the crop is exported as a 512×512 JPEG and sent through the existing profile-photo route.
- This UI update is committed to `facilityfix-development` only. Run the Vite build and test crop positioning/zoom/upload in the local environment before considering it verified.


### Removing an active profile photo

- Any authenticated Manager, Reporter or Repairer can call `DELETE /api/profile/photo` to remove their own active profile photo.
- The endpoint clears the signed-in user's active photo URL and Cloudinary public ID, then attempts to delete the associated Cloudinary image.
- The Profile page shows a confirmation-protected Remove current photo action when an active photo exists. Success/failure is reported through the shared toast notification.
- Removing the active photo does not cancel an already-pending Reporter/Repairer replacement photo request; that request continues through Manager review.


### Shared confirmation modal

- Added `client/src/components/ConfirmationModal.jsx` as the reusable in-app confirmation component.
- Replaced native browser confirmations for removing a user's profile photo, revoking/reactivating a Reporter or Repairer, and approving/rejecting Reporter access requests.
- The modal is centered above the current screen, offers explicit Yes/No actions, supports Escape and backdrop dismissal, restores page scrolling and focus, and disables actions while the confirmed operation is running.
- Verify the modal appearance and all three action flows locally before deployment.


## Inbox and Manager announcements

### Data and API

- `Notification` stores one durable message per recipient. It records system vs. announcement source, category, title/message, optional internal target path, related ticket/announcement references, sender details, and per-user `readAt`.
- `Announcement` stores the Manager's title, message, audience, optional individual recipient, recipient count, and creation time.
- `GET /api/notifications` returns the signed-in user's messages, filter, unread count and pagination cursor. Supported filters: all, unread, system, announcement.
- `PATCH /api/notifications/:id/read` and `PATCH /api/notifications/read-all` only update messages owned by the signed-in user.
- Manager-only `/api/announcements` routes list sent history, list active user recipients, and create an announcement. Audiences: everyone else, Reporters, Repairers, or one selected active account.

### Frontend

- Shared `/inbox` route for Manager, Reporter and Repairer, with All, Unread, System and Announcements filters, unread indicators, read actions and load-older pagination.
- Sidebar Inbox entry and unread count for all three roles. The count refreshes every 30 seconds and when the browser tab becomes active.
- Manager-only `/manager/announcements` composer and sent-announcement history.

### Automatic notification events

- Reporter ticket submission: confirmation to the Reporter and new-ticket alert to Managers.
- Ticket assignment/reassignment: new job to the assigned Repairer, change notice to the previous Repairer when reassigned, and assignment update to the Reporter.
- Ticket workflow: notices for work started, work completed and ticket resolved to the relevant Reporter, Manager and/or Repairer.
- Reporter access: new access-request alert to Managers and a welcome message after account approval/registration.
- Repairer email requests: Manager alert for approval; Repairer receives approval/rejection and final verification messages.
- Profile photos: Manager receives pending approval alerts; Reporter/Repairer receive approval/rejection decisions.

Notification creation for system events is best-effort and occurs after the main data change; notification failure is logged but does not roll back the primary workflow. Announcement delivery is handled as a required batch: if it cannot be delivered, the new announcement is removed and the API returns an error.

### Verification status

- Backend JavaScript syntax parsing passed for the new models, service, routes, server mounts and changed workflow routes.
- Frontend build, browser interaction checks, Manager announcement delivery, per-user read isolation and full event-driven notification testing remain pending locally.
- The implementation is on `facilityfix-development` only; it has not been deployed.


### Stale-session recovery

The App shell now clears an invalid saved session when the authenticated `/api/auth/me` check returns HTTP 401. It removes the saved JWT and user, resets the ticket and Inbox counts, and displays a session-expired message on the login screen. The check also runs when the tab regains focus, not only every 60 seconds. A response from an older session is ignored if a newer token has already been signed in. Server-side token-version logout/revocation remains unchanged.
