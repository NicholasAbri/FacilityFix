# FacilityFix Implementation Plan

## Project baseline

- Repository: `NicholasAbri/FacilityFix`
- Audited base branch: `main`
- Audited base commit: `55ed73805040337acaf1f7e03c23f8fc561aad5f` (`Fix Vercel SPA routing`)
- Development branch: `facilityfix-development`
- Frontend: React 19, Vite 8, React Router 7
- Backend: Node.js, Express 5, Mongoose 9, MongoDB
- Authentication: JWT (8-hour expiry) and bcryptjs
- Image storage: Cloudinary
- Production frontend: https://facilityfix-app.vercel.app
- Production backend: https://facilityfix.onrender.com

This is an existing deployed application. Preserve working behaviour and production data. Work on the development branch/local environment. Do not push to `main`, change production settings, merge, or deploy without the developer's explicit approval.

## Agreed requirements

### 1. Reporter access
- Reporter submits full name, email and password as an access request.
- Manager reviews pending requests and approves or rejects them.
- Reporter gets a clear status experience for pending, approved and rejected requests.
- Approved applicants proceed to the account created through approval; they must not register again.
- Pending/rejected applicants cannot use reporter functions or submit tickets.

### 2. Repairer authorisation
- Manager authorises a repairer by name and email.
- Repairer registers with the authorised name/email; backend assigns the role.
- Manager can revoke and reactivate repairer access.
- Keep the authorised-email approach; do not switch to invitation links without agreement.

### 3. Ticket workflow
- Reporter creates and views their own tickets, including optional photo uploads.
- Manager views tickets, assigns/reassigns repairers, adds assignment notes, sets priority and performs final resolution.
- Repairer views assigned jobs, acknowledges assignments and updates work status.
- Agreed status ownership: `Submitted` → `In Progress` → `Work Completed` → `Resolved`.
- Repairer controls `In Progress` and `Work Completed`; manager controls final `Resolved`.
- Enforce transitions and role permissions in the backend.

### 4. Email notifications
- Notify reporter when a ticket is submitted.
- Notify assigned repairer when a job is assigned/reassigned.
- Notify reporter when a ticket is resolved.
- Prevent duplicate sends where practical and report provider failures honestly.
- Email verification and password reset are later work, not prerequisites for ticket notifications.

### 5. Profiles for Manager, Reporter and Repairer
All three roles get profile pages and can freely update their own full name and username. Username uniqueness must be enforced by the backend.

Profile information includes picture, full name, username, active email, role and account status.

- Full name: all three roles can change their own name freely; no approval required.
- Username: all three roles can change their own username freely; enforce uniqueness server-side.
- Email: Manager and Reporter may initiate a change, but the new address must be verified before it becomes active. Repairer email changes require manager approval and then verification. Keep the current email active until the process finishes.
- Picture: Manager may upload/replace/remove their own picture without approval. Reporter and Repairer picture changes require manager approval. Keep the prior approved picture visible while a new one is pending. Rejection must not remove the prior approved picture. Use a default/initial avatar if no approved picture exists.
- Use Cloudinary if appropriate after inspecting the existing integration. Validate file type and size on the backend.
- Display current active profile data consistently wherever a person appears across all three role experiences. Pending pictures and unverified emails are not active profile data.
- "Notice the change" means app-wide visibility of current profile information, not a separate broadcast notification system.

### 6. Settings
- Provide Settings for all three roles.
- Common settings include account preferences, appearance and security shortcuts.
- Add useful role-specific preferences without duplicating manager administration features.

### 7. Theme
- Implement Light, Dark and System modes where practical.
- Apply theme consistently to all application surfaces and responsive layouts.
- Maintain readable contrast.
- Decide and document whether preference is local or account-synchronised; do not assume cross-device sync without an explicit product decision.

### 8. Ticket readability
- Make urgency, assigned repairer, status, priority and timestamps clearly readable.
- Improve font size, contrast, spacing, hierarchy and responsive behaviour.
- Do not hide or unnecessarily truncate important values.

### 9. Genuine logout
- Add backend-enforced session/token revocation.
- Clear client session state and reject revoked tokens on protected endpoints.
- Ensure browser back navigation cannot restore a valid authenticated session.
- Apply to all roles. Clearing `sessionStorage` alone is not sufficient.

### 10. Menu data caching
- Fetch data on the first visit/fresh session and show an appropriate initial loading state.
- Reuse valid data on revisits in the same active session instead of showing a full-page loader every time.
- Revalidate stale data in the background.
- Invalidate/update affected data after ticket/profile/access mutations.
- Apply consistently to Manager, Reporter and Repairer experiences on desktop and mobile.

### 11. Security and quality
- Preserve and improve role enforcement, password hashing, JWT validation, authorisation checks, upload validation, rate limiting, CORS and sensitive-data handling.
- Backend authorisation is the security boundary; frontend-only checks are insufficient.
- Add appropriate automated tests where feasible. Do not claim tests pass unless actually run.

## Consolidated phased roadmap — 11 December 2026

This roadmap supersedes the earlier phase groupings in this document. It preserves already implemented features and gives all newly agreed requirements a clear implementation order. Complete and verify each phase before moving to the next. A phase may contain separate implementation checkpoints.

### Phase 0 — Baseline and project control
**Status: Consolidated; ongoing project control.**
- Keep all development work on `facilityfix-development`.
- Preserve `main`, production data, Render and Vercel unless the developer explicitly approves a release.
- Maintain this plan and `IMPLEMENTATION_PROGRESS.md` as the source of truth.
- Distinguish implemented, automated-tested, manually verified and pending work.
- Preserve the existing authentication/access workflows, ticket lifecycle, profile management, Settings, cache, notification and security improvements; do not rewrite them unnecessarily.

### Phase 1 — Facility data foundation
**Status: Backend model implementation complete; 33 server tests passed locally. Live route/database verification remains pending until a separate development database is confirmed.**
- Create the single-facility domain model.
- Store facility identity and address, setup state, floors, space categories and spaces.
- Seed built-in space categories and support Manager-created custom categories.
- Give floors and spaces stable identities; support floor display ordering, active/archive state, individual and bulk space creation, editing and moving spaces.
- Prevent duplicate active floor names and duplicate active space names on the same floor.
- Prevent archiving a floor that still contains active spaces.
- Provide authenticated read access to all three roles and Manager-only facility administration APIs.
- Enforce one facility per FacilityFix installation and keep initial Manager provisioning developer-controlled.
- Add model tests and route-level validation checks where practical.
- This phase establishes the backend foundation; the onboarding and full user interface are Phase 2.

### Phase 2 — Manager onboarding and Facility Information
**Status: Implemented and locally exercised.** The user confirmed the wizard rendered, saved the test Facility Profile, registered a floor and initial space, and completed setup in the isolated `facilityfix_local_development` database. The combined frontend build passed with 47 modules.
- After initial Manager login, show a resumable first-time setup wizard if no facility exists or setup is incomplete.
- Collect required facility name and physical address (city/town, region/state and country); optional logo, description, contact email and phone must not block setup.
- Require at least one floor and at least one registered space before setup can be completed.
- Allow setup to be resumed after leaving or closing the browser.
- Build the permanent Facility Information page for all roles: Manager can edit; Reporter and Repairer are read-only.
- Provide Manager tools for facility detail edits, floor creation/renaming/reordering/archiving, category management, and individual/bulk space management.
- Additional floors and spaces can be added after onboarding.

### Phase 3 — Ticket location integration
**Status: Implemented; automated verification passed locally (38 server tests and 48 frontend modules).** The registered/unlisted Reporter selector, stable location snapshots, server validation, and Manager review actions are in place. Full browser end-to-end checks for location submission, role display and both Manager review decisions remain outstanding.
- Replace the free-text-only Reporter location field with a guided floor → space type → specific space selector, with search.
- Show only active registered locations in normal selection.
- Provide a `Location not listed` fallback with a required Reporter-entered description; it must never block a genuine ticket report.
- Store stable facility/floor/space references when a registered location is selected and preserve a location snapshot on every ticket.
- Preserve legacy ticket location strings during migration/compatibility.
- Flag unlisted locations and notify the Manager in-app. Let the Manager either add the location to the catalogue or mark the review complete without adding it.
- Keep location review independent of ticket status; it must not block assignment, repair or resolution.
- Show the same ticket location consistently to Manager, Reporter and assigned Repairer.

### Phase 4 — View Profile from tickets
**Status: Implemented on `facilityfix-development`; local verification passed for 50 server tests, the frontend build (49 modules) and both changed backend syntax checks. Browser profile-modal interaction remains to be confirmed.**
- Add View Profile to ticket cards in Manager, Reporter and Repairer workspaces, including Repairer Work History, on desktop and mobile.
- Use a profile preview/modal so users do not lose their ticket context.
- Show name, role, username, approved profile photo and account status.
- Email address is visible only to the Facility Manager. Reporter and Repairer profile previews do not expose email; the general ticket-list payload also no longer includes the assigned Repairer's email.
- Manager can open the Reporter and currently assigned Repairer profiles on a ticket. Reporter can open the currently assigned Repairer's profile on their own ticket. The assigned Repairer can open the Reporter profile on that assigned ticket.
- Enforce ticket relationship and role-based profile access in the backend. Do not expose password hashes or unrelated account data.

### Phase 5 — Inbox and ticket messaging
**Status: Implemented on `facilityfix-development`; local tests, build and browser verification are pending.**
- Preserve the existing system Notifications and Manager Announcements experience, and split Inbox into **Messages** and **Notifications**.
- Create one shared conversation per ticket for its Reporter, Manager and currently assigned Repairer.
- Create a separate internal discussion per ticket for the Manager and currently assigned Repairer. Reporters cannot list, open or send to internal discussions.
- Enforce participant access on every conversation endpoint. Reporter access is limited to their own ticket; Repairer access is limited to tickets currently assigned to them; Manager can access both conversation types.
- On reassignment, the former Repairer immediately loses access to both conversation types and stale unread message alerts are cleared. Preserve all historical messages; the newly assigned Repairer can access the retained ticket history.
- Store sender name/role snapshots and message timestamps. Support per-user conversation unread state, auto-mark-on-open or explicit mark-as-read, unread conversation indicators and message notifications.
- Paginate message history so older messages remain accessible; message content is limited to 4,000 characters per message.
- Add account-synchronised Inbox preferences in Settings: default view, optional notification categories, and mark-read-on-open controls. Account-access, email-verification and security notices remain mandatory.
- The initial implementation does not include attachments or read receipts showing other participants' read state. Messages are not automatically deleted; a formal retention/cleanup policy remains a later product decision.

### Phase 6 — Reports and exports

**Implementation in progress:** historical ticket events, role-aware Reports APIs/UI, CSV export and print-to-PDF layout have been added to `facilityfix-development`. Local verification and browser testing remain outstanding.
- Build a dedicated Reports area.
- Manager: facility-wide reports and reports filtered to an individual Reporter or Repairer.
- Reporter: own submitted ticket history and reports only.
- Repairer: own assigned/completed work history and reports only.
- Include ticket history, maintenance trends, Repairer workload and location-based reporting.
- Provide useful filters, including date range, status, urgency, priority, floor/space, Reporter and Repairer where permitted.
- Support CSV and PDF export; exports must respect the selected filters and role permissions.
- Add/verify reliable ticket status and assignment history so historical reports and resolution/work-duration metrics are trustworthy.
- Derive all totals from stored records, not manually maintained numbers.

### Phase 7 — Settings completion

**Implementation checkpoint:** existing role-aware Settings and preference persistence are in place; Reports has been added to each role's workspace shortcuts. Live verification is still required.
- Preserve existing account preferences, appearance, role-specific default start page, workspace shortcuts and sign-out.
- Complete outstanding Manager/Reporter/Repairer visual and interaction verification in desktop and mobile layouts.
- Preserve the Inbox preferences and notification controls delivered in Phase 5 and complete role-by-role interaction verification.
- Ensure preference changes are persisted and do not hide mandatory security/account messages.

### Phase 8 — 30-minute inactivity session security

**First implementation checkpoint:** per-device server sessions, 30-minute backend idle expiry, genuine-activity renewal and the two-minute client warning have been added to `facilityfix-development`. Automated/local verification and multi-device testing are pending.
- Apply a 30-minute inactivity limit to Manager, Reporter and Repairer.
- Genuine keyboard, pointer, touch and deliberate scrolling activity resets the idle timer; passive/background polling does not.
- Warn at the recommended 28-minute point with a Stay signed in action; automatically sign out at 30 minutes.
- Re-check elapsed time when the tab/device resumes, so browser throttling or sleep does not extend the session.
- Enforce idle expiry on the backend, not only with a frontend timer.
- Use per-device/per-browser session tracking so an idle session does not terminate another actively used device. Preserve account-wide revocation for access revocation and other security events.
- Existing logout currently increments a per-user token version; design the per-session architecture before changing this behaviour.

### Phase 9 — Email service activation
- Existing transactional email code is present, but real delivery is not signed off.
- Defer email notifications for new features and real-provider delivery tests until the developer has acquired and verified a sending domain.
- Then verify sender configuration and delivery for existing ticket submission, assignment/reassignment, resolution and any subsequently approved message notifications.
- Keep all important in-app notifications working independently of email delivery.

### Phase 10 — Security, data integrity and audit

**Implementation checkpoint:** Manager-only facility audit history is implemented on `facilityfix-development`. Facility configuration changes and Manager Reporter/Repairer access decisions are recorded in an append-only audit stream, with each managed change and its audit entry committed together in a MongoDB transaction. A targeted server-side security review has now covered API role/ownership scoping, uploads, sessions, rate limits and sensitive-data handling. Follow-up hardening for verified-token rate-limit buckets, append-only facility/ticket event records and per-device logout is implemented on the development branch. Local automated verification remains pending; broader end-to-end browser verification belongs to Phase 11.
- Review server-side role and ownership checks for all APIs, including new APIs.
- Keep an append-only, Manager-readable record of important facility configuration changes, including official details, floors, space types, spaces and setup completion.
- Validate inputs, prevent duplicate active location records and protect archived/historical references.
- Verify upload security, session handling, access revocation, sensitive-data exposure and rate limits.
- Plan any data migration/backward compatibility before changing existing ticket records.

### Phase 11 — Full application verification
- Run automated backend tests and frontend production builds.
- Verify Manager, Reporter and Repairer workflows with approved test accounts in an isolated development environment.
- Test facility setup, floor/space management, ticket locations, unlisted-location review, View Profile, conversations, internal notes, Reports, exports, Settings and inactivity timeout.
- Complete desktop, mobile, accessibility, error-state and regression checks.
- Do not use production data for data-changing end-to-end tests.

### Phase 12 — Release and deployment
- Review the final development branch, documentation, migrations and environment configuration.
- Obtain the developer's explicit approval before merging, changing production settings or deploying to Render/Vercel.
- Verify production behaviour after an approved release.

## Working rules
- Inspect before editing; preserve working behaviour.
- Implement one phase at a time.
- Do not rewrite unrelated files or add dependencies without justification.
- Show changed files and explain important decisions in plain language.
- Run relevant lint/build/tests and report exact outcomes.
- Stop at each phase checkpoint for developer review.
- Do not commit, push, merge or deploy without explicit permission.

## Additional agreed requirement — ticket image zoom

Add zoom controls to ticket-photo previews for all roles and locations where ticket images can be opened.

- Provide Zoom in and Zoom out controls.
- Show the current zoom percentage.
- Provide Reset to restore 100% zoom.
- Allow users to drag/pan the image while zoomed in, on desktop and touch devices.
- Keep panning bounded so the image cannot be moved entirely out of view.
- Ensure controls and preview remain usable on desktop and mobile.
- Reuse one shared preview component so the behaviour stays consistent across Manager ticket views, Reporter ticket lists, Repairer assigned jobs and Repairer work history.


## Current implementation checkpoint — 10 December 2026

- Phase 1 ticket-card readability and ticket-image zoom/pan have been implemented on `facilityfix-development`; the user has confirmed these changes work locally.
- Phase 2 has started with the reporter-facing access-request status experience.
- The new status lookup requires the original request email and password, and the endpoint uses the existing registration rate limiter.
- Local build and end-to-end verification of the new status experience are still pending.
- Keep all work on `facilityfix-development`; do not merge, deploy or change production without explicit approval.


## Phase 3 implementation checkpoint — 10 December 2026

Implemented on `facilityfix-development`; local verification is pending.

- Repairers can request only the next valid status for a ticket assigned to their own account: `Submitted` → `In Progress` → `Work Completed`.
- A new repairer-only `PATCH /api/tickets/:id/status` endpoint validates the authenticated role, current assignment and sequential transition.
- Manager ticket controls now expose only the final `Work Completed` → `Resolved` action.
- The manager `/:id/manage` endpoint rejects status changes to `In Progress` or `Work Completed`, while preserving manager priority updates.
- Added `tokenVersion` to User with default zero. New JWTs include the version; protected API requests compare the token's version with the current User record.
- Added authenticated `POST /api/auth/logout`, which increments the version and invalidates existing tokens for that user.
- Client sign-out calls the server endpoint and always clears local session storage. If server revocation cannot be confirmed, the app shows a warning rather than pretending revocation succeeded.
- The token-version approach revokes all sessions for that user, not just one browser session. Previously issued JWTs are treated as version zero until a logout increments the account version.
- No live tickets or accounts were changed as part of this implementation.


## Verification update — Phases 2 and 3

This update supersedes earlier pending-verification notes above.

- The user confirmed the Reporter request-status page works locally.
- On 10 December 2026, the user confirmed the Phase 3 workflow and logout implementation is working locally after pulling the development branch and running the frontend production build and backend syntax checks successfully.
- Continue to avoid testing data-changing actions against a database whose separation from production has not been confirmed.

## Phase 4A — Profile details and profile photo approvals

Implemented on `facilityfix-development`; local verification is pending.

- Add a shared My Profile page for Manager, Reporter and Repairer.
- Allow all three roles to edit their own full name and unique username.
- Keep email read-only in this subphase; email changes are reserved for Phase 4B because they must be verified before activation.
- Add profile photo fields to User and display the active profile photo in the workspace sidebar and top bar.
- A Manager can replace their own profile photo immediately.
- Reporter and Repairer photo replacements are stored as pending requests. Their previous approved photo remains active until a Manager approves the replacement.
- Add a Manager-only queue to approve or reject submitted photo replacements.
- Rejected and superseded Cloudinary images are cleaned up after the corresponding database update.
- Name changes also update the corresponding ReporterAuthorization or RepairerAuthorization display name so manager lists remain synchronized.

### Phase 4A local verification

1. Pull the latest `facilityfix-development` branch.
2. Run the client production build and backend syntax checks.
3. Inspect the profile page for Manager, Reporter and Repairer accounts.
4. Test username format validation and duplicate username rejection using a separate test database.
5. Test immediate Manager photo replacement.
6. Test Reporter and Repairer photo requests, Manager approval, Manager rejection, and confirmation that the existing approved photo remains active while a request is pending or rejected.
7. Confirm that non-Manager roles cannot access the Manager photo-request API.
8. Do not upload or mutate profile photos for real users until a separate test environment is confirmed.

## Phase 4B — Verified email changes

Not implemented yet.

- Choose and configure a supported email delivery provider.
- Keep the existing email active until the new address completes a time-limited verification flow.
- For Repairers, require Manager approval of the requested new address before sending/accepting the final verification step, then activate only after verification.
- Check uniqueness against existing accounts and authorizations before allowing activation.
- Keep pending/unverified addresses private and do not display them as the active email.


## Phase 4A and 4B implementation update — 10 December 2026

Both profile subphases have now been implemented on `facilityfix-development`; local verification is pending.

### Phase 4A — profile basics and photos

- Shared profile page for Manager, Reporter and Repairer.
- Editable full name and unique username.
- Active profile photo stored on User and displayed in the sidebar and top bar.
- Manager photo uploads update immediately.
- Reporter and Repairer replacement photos are held for Manager approval. Existing approved photos remain active until approval.
- Manager photo-request queue supports approval and rejection.
- Reporter/Repairer name edits update their authorization records.

### Phase 4B — verified email changes

- Manager and Reporter requests send a single-use verification email to the proposed address.
- Repairer requests first wait in the Manager's email-change approval queue; approval then sends the verification email.
- The current email remains active until the new address is verified.
- Verification tokens are 256-bit random values, stored as SHA-256 hashes, and expire after 30 minutes.
- Opening the email link only opens a confirmation page. A deliberate button press sends the verification POST, avoiding account changes from automatic inbox link previews.
- The final email update also synchronizes Reporter/Repairer authorization records in the same MongoDB transaction.
- Email delivery uses the Resend REST API and requires `RESEND_API_KEY` and `EMAIL_FROM` environment variables. These credentials have not been configured by this code change.
- Set `CLIENT_URL` to the correct frontend origin for each environment. For local development use the local Vite origin; for Render use the production Vercel origin.
- Optional `CLOUDINARY_PROFILE_FOLDER` lets local/development profile images use a separate Cloudinary folder from production.

### Before live email testing

1. Create/configure the Resend account and verify the sending domain/address.
2. Add `RESEND_API_KEY` and `EMAIL_FROM` to the local server environment and Render separately, without committing secrets.
3. Set local `CLIENT_URL` to the Vite origin and Render `CLIENT_URL` to the deployed frontend URL.
4. Set a development-only `CLOUDINARY_PROFILE_FOLDER` for local profile uploads.
5. Use a dedicated development database and test accounts for all profile edits, email requests, approvals and photo uploads.
6. Run the frontend build and backend syntax checks after pulling the branch.

The implementation is not locally validated and must not be deployed until these steps and the end-to-end tests are complete.


### Phase 4 profile usability enhancement

- Add toast feedback to profile updates and email/photo requests for all three roles.
- Provide a pre-upload square crop editor with drag-to-position, zoom and reset controls; upload the cropped output through the existing photo approval flow.
- Verify the toast behavior, crop preview/export, and role-specific Manager-vs-approval photo behavior locally before deployment.


- Allow all three roles to remove their own active profile photo from My Profile. The removal clears the user's current photo and attempts Cloudinary cleanup; pending replacement requests continue through their existing approval flow.


- Use a consistent in-app Yes/No confirmation modal instead of browser-native confirmation dialogs for destructive or approval actions. Initial replacement covers profile-photo removal, Manager access revoke/reactivation, and Reporter access-request approval/rejection.


## Inbox and Manager announcements

- Add persistent per-user Notifications with read/unread state and role-scoped delivery.
- Provide a shared Inbox for Manager, Reporter and Repairer with all/unread/system/announcement filters, mark-as-read and mark-all-as-read.
- Add a Manager-only announcement composer and history with audiences: everyone else, Reporters, Repairers, or an individual active user.
- Connect system notifications to ticket creation, assignment/reassignment, status changes, access requests, profile-photo decisions and Repairer email approval/verification.
- Refresh the sidebar unread count periodically and when the user returns to the app.
- Validate that users can only retrieve and mark their own notifications; test all three roles, audience targeting, announcement delivery, and linked page navigation before deployment.


## Phase 5 implementation checkpoint — 10 December 2026

Implemented on `facilityfix-development`; local browser verification is pending.

- Shared `/settings` route restricted to authenticated Manager, Reporter and Repairer roles.
- Sidebar Settings navigation and page title added for all three roles.
- Light, Dark and System choices are available through an accessible selection group.
- The selected choice is saved under `facilityfix_theme` in browser local storage.
- System mode uses `prefers-color-scheme` and listens for operating-system preference changes.
- Theme tokens cover the page canvas, common card surfaces, text hierarchy, borders, form fields and the sticky workspace header.
- The public login/registration surfaces use the same saved theme preference.
- No account-level theme sync is implemented; this is intentionally a browser-local preference.

## Profile-photo request toast refinement

- Manager approval/rejection results now use the same top-right `.profile-toast` style used by My Profile.
- Toasts dismiss automatically after four seconds, with a manual close control.
- Page-load errors remain visible in the page as actionable errors; decision results no longer remain as persistent rectangular success messages.

## Blueprint Phase 9 implementation checkpoint

Security hardening has started on `facilityfix-development`:

- Access revocation and later reactivation for registered Reporters and Repairers now invalidate previously issued JWTs through `tokenVersion`; reactivated users must sign in again.
- Ticket and profile photo uploads now check file signatures in addition to the declared MIME type, with the existing 5 MB and one-file limits preserved.
- Authorized account registration and the initial Manager setup script enforce bcrypt's 72-byte password limit.
- Added automated tests for JPEG, PNG and WebP signature validation and invalid/mismatched input.

The wider audit confirmed existing JWT checks, role-scoped route protection, active Reporter/Repairer authorization checks, login/registration/API rate limits, Helmet, explicit CORS origins, hashed single-use email-verification tokens and Manager-controlled profile-photo moderation.

Local execution of the expanded Node test suite, syntax checks and isolated end-to-end checks remain pending. Do not test state-changing account or upload flows against the original database. No production changes have been made.

## Blueprint Phase 6 — Settings implementation update

The shared Settings page now includes account details, security shortcuts, account-synchronised appearance preferences, a role-specific default start page and quick links for each workspace.

### Role-specific start pages

- Manager: Overview, New Tickets, All Tickets.
- Reporter: Overview, Report an Issue, My Tickets.
- Repairer: Overview, Assigned Jobs, Work History.

### Persistence and access

- Appearance and default start page are stored on the User account and returned by login/current-user/profile APIs.
- The authenticated preference endpoint only accepts the supported preference fields and validates default-page choices against the signed-in role.
- App navigation uses the selected start page when entering the workspace.
- Settings links to existing Profile and workspace pages; Manager administration screens are not reimplemented inside Settings.

Local test execution, frontend build and Manager/Reporter/Repairer responsive visual review remain required before Phase 6 can be marked verified.


## Additional design discussion — Inbox messaging and ticket profiles (11 December 2026)

This section records the current product discussion. Items marked **recommended / not yet final** are design proposals, not implementation instructions.

### Inbox and communication

- The existing Inbox is an in-app notification centre for system notifications and Manager announcements. It currently supports All, Unread, System and Announcements filters, marking messages read, and loading older messages.
- The proposed Inbox structure is to separate **Messages** from **Notifications**. Notifications retain system updates and Manager announcements; Messages becomes the place for ticket conversations.
- Recommended messaging model: conversations are attached to individual tickets, rather than creating unrestricted person-to-person chat.
- Recommended shared conversation participants: the Reporter who submitted the ticket, the Manager, and the Repairer currently assigned to it. This allows all authorised participants to see relevant ticket communication.
- Recommended staff-only internal notes: a separate conversation/notes area visible only to the Manager and assigned Repairer, for internal coordination that should not be visible to the Reporter.
- Access must be enforced by the backend against the ticket and current authorised participants. Reassignment must update access without deleting historical messages. New messages should create unread Inbox indicators/notifications for relevant participants.
- The precise messaging rules, participant permissions, retention behaviour, attachments, read receipts, and whether the shared conversation and internal notes are both included in the first release remain **open design decisions**.
- An Inbox section is proposed for Settings. Possible preferences include default Inbox tab/view, notification categories, and read behaviour. The exact controls and which notifications are mandatory remain **open design decisions**. Critical account/security notices should not be hidden by preference settings.

### View Profile from tickets

- Add a **View Profile** action on ticket cards and ticket detail pages.
- Make the feature available consistently across the Manager, Reporter and Repairer workspaces, on desktop and mobile.
- The intended profile context is the people associated with that ticket, with role-based visibility rather than unrestricted access to every account.
- Recommended presentation: open a profile preview/modal so the user can inspect the person's details without losing their place in the ticket.
- The current minimum profile identity fields are full name, email and role. Additional fields such as profile photo and username have been proposed but are not yet confirmed as part of the ticket profile preview.
- Email visibility must follow role-based privacy rules. Users must not gain access to private account information merely because a View Profile link exists.

### Repairer role clarification

- The Repairer is responsible for carrying out the maintenance work assigned by the Manager.
- The Repairer reviews the ticket description, location, urgency and photos; performs the repair; communicates relevant progress; and updates the job status to **In Progress** and then **Work Completed**.
- The Manager retains responsibility for the final **Resolved** status.
- A Repairer specialisation field (for example, plumbing or electrical work) was suggested as a possible future profile enhancement; it is not yet an agreed requirement.

**Implementation status:** These are product-design notes only. No messaging system, Inbox preferences, or View Profile ticket actions are claimed as implemented by this discussion.


## Confirmed facility scope — single building (11 December 2026)

The developer confirmed that the initial FacilityFix deployment manages **one physical building**, not a multi-building campus or portfolio. That building contains multiple spaces such as washrooms, rooms and other internal areas.

### Product direction under discussion

- Create one Facility Profile for the building, visible to Manager, Reporter and Repairer.
- The Manager is the only role permitted to create or edit official facility information and the building's location catalogue. Reporter and Repairer have read-only access.
- Ticket locations should identify a specific internal space, rather than relying only on unrestricted free text.
- A proposed location structure is: **Floor/Level → Space type → Specific space/name**. Examples include Second Floor → Washroom → Men's Washroom, or Ground Floor → Room → Room 04.
- The location catalogue should support the building's actual spaces (for example rooms, washrooms, offices and corridors). The exact fields, categories, floor naming and whether spaces can be added directly during ticket submission remain open decisions.
- Any location-catalogue design must work consistently for Reporter ticket submission, Manager ticket review/assignment and Repairer assigned-job views.

**Status:** Single-building scope is confirmed. Facility Profile details, location catalogue structure and ticket-form integration remain design decisions; no facility-management code is implied by this note.


### Confirmed building layout — multiple floors (11 December 2026)

The developer confirmed the single building has **multiple floors**. The FacilityFix location catalogue should therefore support multiple named or numbered floors/levels within the one building, with spaces belonging to a specific floor. A proposed ticket-location hierarchy is:

**Facility → Floor/Level → Space type → Specific space/name**

Examples:
- Ground Floor → Washroom → Men's Washroom
- First Floor → Room → Room 104
- Second Floor → Office → Accounts Office

The exact floor labels, space categories, and whether sub-areas are needed remain to be agreed. Do not assume floor count or invent the building's actual spaces.


### Confirmed location-category decision — predefined and custom types (11 December 2026)

The developer confirmed that FacilityFix must support **both predefined space types and Manager-created custom space types**.

- Provide a built-in list of common categories, such as Washroom, Room, Office, Corridor, Store, Reception, Staircase and Kitchen.
- Allow the Manager to create additional categories that fit the building, such as Generator Room, Server Room, Security Post, Electrical Room or Pump Room.
- The Manager maintains the categories and adds/edits the actual spaces on each floor.
- Keep category and specific space distinct. Example: Floor = First Floor; Space type = Washroom; Specific space = Men's Washroom.
- Reporters select from configured locations when submitting a ticket; they do not create or rename space types or building locations in the normal reporting flow.
- Repairers and Managers see the same selected location in ticket details and assigned-job views.

This decision is agreed product scope. Exact built-in category list, custom-category validation, and location-management UI details remain to be designed.


## Confirmed initial Manager provisioning authority — developer-controlled (11 December 2026)

The developer confirmed that **the FacilityFix developer provisions the initial Manager account**. For the current project, the developer is the person building and configuring FacilityFix.

- The developer is not a fourth in-application role and does not appear in the FacilityFix role hierarchy.
- The developer securely creates the first Manager account through a trusted server-side provisioning process, not through public self-registration.
- Once provisioned, the Manager is the highest-authority user within the FacilityFix application.
- The Manager then signs in and completes first-time Facility Profile setup, including the building's official information, multiple floors, and spaces.
- Reporter access remains Manager-approved. Repairer access remains Manager-authorised.
- There is no public Manager registration page, no superadmin role, and no additional in-app authority tier in this single-facility design.
- The existing server-side initial Manager provisioning script is the starting point. Any future activation/invitation flow must preserve the rule that only the developer-controlled trusted provisioning process can establish the first Manager.

This is an agreed product and security decision. No application code has been changed by recording it.


### Confirmed first-login facility onboarding rule (11 December 2026)

The developer approved a guided, resumable first-time setup wizard for the initial Manager.

- After first successful login, if no facility setup has been completed, route the Manager to the Facility Setup welcome screen rather than the normal Manager dashboard.
- Use a guided sequence: (1) facility information, (2) building floors, (3) spaces/locations, and (4) review and confirmation.
- Save progress between steps so leaving or closing the browser does not discard completed setup information.
- The Manager must provide the facility's required core information, add at least one floor, and register at least one initial space/location under a floor before completing setup and entering the normal dashboard.
- Do not require the Manager to catalogue every space in the building during onboarding. Additional floors, categories and spaces can be added later from Facility Information management.
- Once setup is complete, normal role workflows become available. Facility-dependent ticket creation and management must use the configured facility and location data.
- The Manager can revisit Facility Information later to update permitted facility details and maintain floors/spaces.

This onboarding rule is agreed product scope. Exact required facility fields, validation rules, and the detailed step UI still need design before implementation.


### Facility Profile fields — agreed baseline (11 December 2026)

The developer agreed to the proposed Facility Profile structure for the single-building FacilityFix deployment.

**Required during initial setup**
- Official facility/building name.
- Physical address/location, structured to capture the relevant locality details: city/town, region/state and country.

**Optional during initial setup; editable later**
- Facility logo.
- Brief facility description.
- Official facility contact email.
- Main facility contact phone number.

**Visibility and permissions**
- The Facility Profile is separate from the Manager's personal profile.
- Manager, Reporter and Repairer can view the same facility information.
- Manager can edit official facility details.
- Reporter and Repairer have read-only access.

The facility name and physical location are the minimum required facility identity details. Optional details should not block the Manager from completing first-time setup. Exact address-field validation and display formatting can be determined during implementation design.


### Confirmed floor-order management (11 December 2026)

The developer approved allowing the Manager to reorder floors independently of their names.

- The Manager can change the display order of floors in Facility Information and location selectors.
- Reordering must not rename floors or alter the identity of any floor or space.
- Existing tickets must continue to reference the same floor/space records after reordering; ticket history and location references must not be rewritten.
- The selected order is a presentation/sorting attribute, not a change to the building's historical maintenance records.


### Confirmed space creation methods (11 December 2026)

The developer approved **both individual and bulk space creation** for the Manager.

- The Manager can add one space at a time, entering its floor, space type, name and optional description.
- The Manager can also create multiple spaces in one operation, useful for repeated rooms or similar spaces during initial setup.
- Each created space must still receive its own stable unique identity and retain its own floor, category, name and status.
- Bulk creation must validate entries and report which spaces were created or need correction; it must not silently discard invalid or duplicate entries.
- Tickets must reference the individual space record and preserve a location snapshot for historical accuracy.

The exact bulk-entry interaction (for example, entering a list of room names in a multi-row form) remains a UI design detail.


### Confirmed Reporter location fallback (11 December 2026)

The developer approved allowing a Reporter to submit a ticket when the affected area is not present in the registered location catalogue.

- The normal flow is to select a registered active floor, space type and specific space.
- Include a **Location not listed** fallback.
- When selected, require the Reporter to enter a useful free-text location description. Additional directions/landmarks can also be supplied.
- Do not block ticket submission solely because the location is not yet registered.
- Preserve the Reporter-entered location as a snapshot on the ticket, clearly distinguishing it from a registered location reference.
- The Manager can review the unlisted location and decide whether to add a new floor/space or category to the official catalogue. Reporters cannot directly modify the catalogue.
- Existing ticket location history must remain unchanged if the Manager later adds or renames a matching registered location.

The exact notification behaviour for unlisted locations and any Manager review queue remain to be designed.


### Confirmed review workflow for unlisted ticket locations (11 December 2026)

The developer confirmed the following behaviour:

- When a Reporter submits a ticket with **Location not listed**, FacilityFix creates an in-app notification for the Manager and visibly flags the ticket as needing location review.
- **Email notification for this event is deferred** until the developer has acquired and verified a sending domain. Do not add a new email dependency/configuration or represent this email as active before domain setup is complete.
- The Manager can review the unlisted location and either:
  1. Add the relevant floor/space/category to the official location catalogue; or
  2. Mark the location review as complete without adding anything, when the description is sufficient or no new registered space is needed.
- Location review state is separate from ticket workflow status. It must not block submission, assignment, repair progress or resolution.
- The ticket retains the original Reporter-entered location snapshot regardless of the review outcome.

The exact review-state labels, audit fields and whether the Manager may revise the review outcome later remain implementation details to define.


## Reports and ticket-history design — 11 December 2026

The developer approved adding a dedicated **Reports** area to FacilityFix. This is product scope for design and later implementation; it is not currently claimed as implemented.

### Role-based access

- **Manager:** Facility-wide maintenance reports and complete ticket history. The Manager can filter and generate reports for the whole facility, a date range, floor/location, status, urgency/priority, and an individual Reporter or Repairer.
- **Reporter:** Personal reports and ticket history limited to tickets they submitted.
- **Repairer:** Personal work reports and job history limited to tickets assigned to them, including their assignment/work history.

Backend authorization must enforce these data boundaries; hiding report filters in the frontend is not sufficient.

### Proposed Manager reports

- Ticket history: all tickets, historical statuses and dates.
- Maintenance trends over a selected period.
- Repairer workload and work history.
- Location-based reports by floor and space.
- Individual Reporter reports showing only that person's submitted tickets.
- Individual Repairer reports showing that person's assigned/completed work.

### Filters and export

- Candidate filters: date range, ticket status, urgency, manager-set priority, floor, space, Reporter and Repairer.
- Initial export formats proposed: CSV for spreadsheet analysis and PDF for printable reports.
- Exports must respect the active filters and the signed-in user's report permissions. Include the report generation date and selected reporting period.
- Report totals and summaries must be derived from persisted ticket records and the authoritative ticket history, not hand-maintained counters.
- Historical location and assignment details must remain accurate when locations are renamed/moved or tickets are reassigned.

### Remaining design decisions

- Final list of report types and metrics.
- Whether CSV/PDF export is available to Reporter and Repairer or limited by role.
- Exact columns and presentation for each report.
- Ticket status-change/audit history data required to calculate reliable resolution and work-duration metrics.
- Pagination, large-export handling and export limits.

The Manager's ability to generate reports for an individual Reporter or Repairer is specifically approved.


## Confirmed 30-minute inactivity sign-out policy (11 December 2026)

The developer requires automatic sign-out after **30 minutes without user activity**, consistently for all three FacilityFix roles: Manager, Reporter and Repairer.

### Required behaviour

- Apply the same 30-minute idle limit to every authenticated role.
- Count genuine user interaction with the FacilityFix interface as activity (for example, keyboard, pointer/click, touch and deliberate scrolling).
- Background polling, automatic Inbox refreshes, unread-count refreshes and other passive API requests must **not** reset the inactivity clock.
- When 30 minutes of inactivity are reached, end the authenticated session, clear the local session and require the user to sign in again.
- The idle duration must be measured using elapsed time, not a timer that assumes the browser tab/device remained awake. Re-check elapsed idle time when a hidden tab becomes visible or the device resumes.
- Enforce expiry on the backend as well as in the frontend. A client-only timer is not sufficient because an old token must not continue authorising API requests after the idle limit.
- Keep this policy separate from the existing JWT absolute expiry and account-wide token-version revocation.

### Session architecture consideration

The current logout endpoint increments the User tokenVersion, which invalidates every session belonging to that account. An inactivity timeout should ideally expire only the idle browser/device session, not sign the same user out of another actively used device. Before implementation, design per-session idle tracking/revocation (for example, a server-side session record tied to a unique session identifier), while preserving account-wide revocation for security events such as access revocation. Do not simply call the existing account-wide logout endpoint from an idle timer without addressing this distinction.

### Recommended user experience (proposal)

- Show a brief warning shortly before expiry (recommended: at 28 minutes), explaining that the session will end after two more minutes of inactivity.
- Provide a **Stay signed in** action. A deliberate selection counts as activity and renews the idle period.
- If the user does nothing, sign out at the 30-minute mark.
- After timeout, show a clear message on the sign-in screen explaining that the user was signed out due to inactivity.

The 28-minute warning and exact warning wording are UX recommendations; the 30-minute inactivity limit and coverage of all three roles are confirmed requirements.


### Phase 1 implementation checkpoint — Facility backend foundation

**Backend foundation added on `facilityfix-development`; runtime and local test verification pending.**

- Added a singleton Facility model for the one-building deployment. Floors, space types and spaces are embedded subdocuments with stable MongoDB IDs; this keeps the single-building structure and its updates in one atomic Facility document.
- Added the required facility name and structured physical location fields, plus optional description/contact/logo fields and draft/complete setup state.
- Added the agreed predefined categories: Washroom, Room, Office, Corridor, Store, Reception, Staircase and Kitchen. Manager-created custom categories are supported.
- Added floor ordering, active/archive state, and Manager endpoints for floor creation, renaming, reordering and guarded archiving.
- Added Manager endpoints for custom space-type creation, renaming and guarded archiving. Built-in category names are protected from rename/archive.
- Added single-space and bulk-space creation (up to 100 per request, all-or-nothing validation), space editing/moving and archival.
- Added duplicate checks for active floor names, active space-type names, and active space names on the same floor. The same space name remains allowed on different floors.
- Active spaces must reference an active floor and active space type. A completed facility must retain at least one active floor and one active space. Floors cannot be archived while active spaces remain on them.
- Added authenticated facility read access and Manager-only mutation/setup routes. Reporters and Repairers cannot retrieve draft facility information; the Manager can resume a draft.
- Added Manager setup-status endpoint and a setup-completion endpoint requiring at least one active floor and space.
- Mounted the new router at `/api/facility`. Existing Manager provisioning remains the trusted developer-controlled entry point; no public Manager registration was added.
- Added 12 model validation tests. No frontend onboarding, navigation, ticket-location integration or production changes are part of this checkpoint; those belong to later phases.

**Next verification:** pull the branch, run the backend test suite and Node syntax checks, then verify the endpoints with an isolated development database and approved test Manager account. Do not create or modify facility records in production or an unconfirmed database.

## Phase 2 implementation checkpoint — initial Manager setup wizard

The Manager-first-login setup wizard has been implemented on `facilityfix-development`. It uses the existing `/api/facility` endpoints and does not introduce a new backend data model or test-only application feature.

- Manager access to the normal workspace is gated by the Facility setup-status endpoint.
- An absent or incomplete Facility directs the Manager to the resumable setup wizard.
- The wizard saves Facility details, floors, categories and spaces through the existing authenticated Manager endpoints.
- It supports both individual and bulk space creation.
- Setup completion remains server-validated and requires at least one active floor and one active space.
- The Facility setup route provides a focused layout with sign-out; the regular workspace sidebar is not shown during setup.
- Local build, responsive browser review and database-backed behaviour remain to be verified.

The shared Facility Information page and its Manager editing tools have been added in the Phase 2 implementation checkpoint below; the latest combined local build and browser verification remain pending.

### Phase 2 implementation checkpoint — shared Facility Information page

A role-aware Facility Information page has been added at `/facility`:
- Manager can edit Facility Profile details and manage the floor/category/space catalogue.
- Reporter and Repairer can view the completed Facility Profile and active location catalogue but cannot edit it.
- Manager operations use the current Facility API: edit Facility details; add/rename/reorder/archive floors; add/rename/archive custom categories; add one or many spaces; edit/move/archive spaces.
- Built-in space types remain protected. Archival retains historical records, and the UI mirrors backend rules that protect required active floors, categories and spaces.
- The new page is linked in all three role navigation menus.

The shared page has been implemented but the latest combined frontend build and desktop/mobile browser checks are still required. Facility logo upload/display management is not included in this checkpoint; the current Facility API does not expose a logo update operation.


## Phase 3 implementation checkpoint — 11 December 2026

The first implementation checkpoint covers the Reporter selector, structured location references/snapshots, legacy compatibility, and Manager review of unlisted locations. Implementation is on `facilityfix-development`; frontend build, server tests and local end-to-end verification are pending. No live ticket or facility records were changed. Review remains independent of the ticket's maintenance status.

## Phase 4 implementation checkpoint — 11 December 2026

The first implementation checkpoint adds a shared, responsive ticket-participant profile preview to Manager, Reporter and Repairer ticket experiences. It includes a backend relationship-checked profile endpoint, an explicit email visibility policy (Manager only), and automated access/privacy helper tests. Implementation is on `facilityfix-development`; local tests, syntax checks, frontend build and browser verification are pending.

## Phase 6 — Reports and exports: historical event foundation

### Implementation checkpoint — ticket lifecycle events

The first backend foundation for reliable historical reporting has been added on `facilityfix-development`.

- Added `server/models/TicketEvent.js`, an append-only event model with ticket and ticket-number references/snapshots, unique event key, event type, authenticated actor identity/name/role snapshots, previous/new values and occurrence timestamp.
- Added indexes for ticket chronology, actor chronology, event-type chronology and unique event keys.
- Added `server/services/ticketEvents.js` to persist ticket mutations and their event records in one MongoDB transaction. This prevents a ticket update from being committed without its corresponding history record.
- Integrated event recording into ticket creation, initial assignment/reassignment, Repairer status transitions, Manager resolution, priority changes and unlisted-location review.
- Location catalogue addition during review is committed in the same transaction as the ticket review state and event.
- Events are created from the authenticated server-side user and server-derived previous/current values; request payloads cannot provide actor snapshots.
- Private assignment notes are not copied into event records.

**Not yet verified:** local Node tests, syntax checks, MongoDB transaction behaviour against the isolated development database, and route-level event assertions. The first role-aware Reports API/UI and CSV/print-to-PDF exports have since been added; see the implementation checkpoint below. Local verification and additional refinements remain outstanding. Existing tickets are not backfilled; historical event reporting begins only for actions recorded after this implementation is deployed to the development environment.

### Phase 6 implementation checkpoint — Reports API, workspace and exports

The first Reports feature slice has been added to `facilityfix-development`. It is implemented in code but has **not yet been locally verified or browser-tested**.

**Backend**
- Added `server/services/reports.js` for date/status/urgency/location/account filter validation, role-based ticket scoping, trend/location/workload aggregations, report row serialization and CSV generation.
- Added `server/routes/reports.js` with authenticated `GET /api/reports` and `GET /api/reports/export.csv` endpoints.
- Mounted the Reports router in `server/server.js`.
- Manager reports can cover the facility and filter to an individual registered Reporter or Repairer. Reporter reports are restricted to their own submitted tickets. Repairer reports are restricted to tickets assigned to that Repairer now or recorded in their own historical assignment events.
- Report categories: ticket history, monthly maintenance trends/status/urgency breakdowns, Repairer workload, and location reports.
- Supported filters are scoped to the report category: ticket history uses date range, status, current urgency labels, Reporter and Repairer; maintenance trends use date range; repairer workload supports Repairer selection; location reports support floor and space.
- Legacy stored urgency values are mapped to current user-facing labels. Priority is intentionally not exposed as a report filter until Manager priority assignment is available in the site.
- CSV export follows the same authentication, role scope and filters as the on-screen report. Spreadsheet formula-leading cells are neutralized.
- Report query results are capped at 5,000 tickets per request and expose total/returned/truncated metadata so the user can narrow filters for large result sets.

**Frontend**
- Added `client/src/pages/ReportsPage.jsx` and the Reports route/navigation entry for Manager, Reporter and Repairer.
- Manager sees the four report categories; Reporter and Repairer see their own ticket-history view only.
- Added category-specific date, status, urgency, floor, space, Reporter and Repairer filters; account filters are Manager-only. Unsupported priority filtering was removed until the Manager UI exposes priority assignment.
- Added CSV export and browser print layout for Print / Save PDF.
- Added responsive report tables, summary cards, activity history and print styling in `client/src/App.css`.

**Historical integrity**
- Added the `ticket_edited` event type and records Reporter edits to an eligible unassigned Submitted ticket, preserving previous/new location snapshots, description and urgency in the same transaction as the edit.
- Assignment history is read from immutable assignment-event snapshots, so a former Repairer can see only tickets linked to their own assignment history; the current assignee name is not exposed to a former Repairer.
- Existing tickets/events are not backfilled. The report must be understood as complete only from the point at which the corresponding events began being recorded; older records remain usable as current ticket records, but earlier lifecycle changes cannot be reconstructed reliably.
- The current trend report groups ticket creation by month and provides current status/urgency totals. More advanced duration/SLA trends are not claimed because the full pre-feature status history is unavailable.

**Not yet verified**
- Run the backend suite and syntax checks after pulling the implementation.
- Run the Vite production build.
- Verify report authorization, filters and exports with the isolated development database and approved test accounts.
- Check CSV contents and browser Print / Save PDF on desktop and mobile.
- Validate the 5,000-ticket cap and report performance against realistic development data.

No production data, production configuration, deployment or `main` branch was changed by this implementation.

## Additional agreed requirements — ticket decisions and Inbox alerts (12 December 2026)

### Ticket cancellation, rejection and Manager intervention

Keep the four existing work statuses (Submitted, In Progress, Work Completed, Resolved) and add two distinct terminal outcomes (Rejected, Cancelled). Never use cancellation or rejection as a substitute for resolution.

- Reporter cancellation: The Reporter may cancel only a Submitted ticket that has never been assigned. Cancellation is immediate and requires a non-empty reason. It is not available once a Repairer has ever been assigned, even if the Manager later cancels that assignment.
- Manager rejection: The Manager may reject only a Submitted ticket that has never been assigned. A reason is mandatory. Notify the Reporter and preserve the outcome and reason in the ticket record/history.
- Cancel assignment: After assignment but before work begins (still Submitted), the Manager may cancel the assignment with a mandatory reason. The ticket returns to the unassigned Submitted queue and may be reassigned. The former Repairer and Reporter are notified. A permanent historical assignment marker prevents Reporter editing/cancellation rights from returning, and the Manager cannot reject that ticket afterward.
- Stop work: In exceptional circumstances, the Manager may stop an assigned ticket only while it is In Progress. A mandatory reason is recorded, the ticket becomes Cancelled, and the Reporter and assigned Repairer are notified.
- No cancellation/rejection/stop-work action is available after Work Completed or Resolved.
- Never delete rejected/cancelled tickets. Keep them visible in Reporter and Manager records, with their reason and recorded date. Keep them separate from active work queues and from resolved totals. Manager-stopped jobs remain in the assigned Repairer's work history.
- Persist each decision in the append-only ticket history with actor and reason. Keep assignment cancellation as a separate history event; it does not close the ticket.

### Inbox reminders and in-app notification sound

- After login, if there are unread notifications or unread chat conversations, animate/highlight the Inbox menu and show a short prompt pointing to it. Keep the unread badge accurate without double-counting message notifications and unread chat threads. The reminder disappears while the user is in the Inbox.
- Existing unread items discovered at login are silent. Do not replay sounds for old unread messages or notifications.
- Play one short, consistent sound when a new unread notification arrives during the current signed-in session, including while the user is on another page. Do not play a sound when the user is already viewing that exact conversation.
- All roles (Manager, Reporter and Repairer) use the same behaviour. Add an account-level sound on/off preference. Sound preference must not disable visual Inbox notifications.
- Browser audio may require a user gesture before the browser allows playback. In-app sounds operate while FacilityFix is open; closed-app/push notifications are a separate future capability.


## Post-demo UX redesign roadmap — 14 December 2026

This seven-phase sequence governs the current post-demo user-experience redesign. It is separate from the earlier 12-phase technical delivery roadmap and does not rewrite completed implementation history. Continue to work on `facilityfix-development`; keep `main`, production data and deployed services untouched unless the developer explicitly approves a release.

### Phase 1 — App shell and navigation
- Complete the responsive mobile app shell, role-specific bottom navigation and More menu.
- Add the approved FacilityFix logo to the far-left side of the mobile workspace header. Use the exact supplied/approved logo asset; do not substitute a generic monogram or the Vite favicon.
- Remove all manual page-level Refresh controls. Preserve distinct actions such as pagination, clearing filters, resetting a view, and retrying a failed request.
- Keep data loading automatic on page entry and after successful changes. Add appropriate background revalidation for active lists, pause polling while the document is hidden, and revalidate when the app becomes visible again. Fetch only the affected resources.

### Phase 2 — Authentication and onboarding
- Use first names in registration/login welcome messages and time-aware dashboard greetings.
- Use one shared FacilityFix sign-out confirmation dialog for desktop, mobile and Settings.
- Show a clear pending state during sign-out, revoke the current session, transition cleanly to the login experience, and report successful sign-out without exposing a browser-native prompt.

### Phase 3 — Dashboards and analytics
- Refine role-specific dashboard layouts and information hierarchy.
- Provide relevant search/filter controls for report and analytics records where they improve navigation.

### Phase 4 — Tickets and permissions
- Complete the facility-wide Reporter maintenance board while keeping edit, assignment and conversation permissions role-scoped.
- Add ticket search and filters above ticket lists; provide relevant filters for assigned Repairer jobs and history.
- Keep search/filter choices limited to fields the signed-in role is permitted to see or act on.

### Phase 5 — Forms and management
- Build one accessible, reusable FacilityFix dropdown component and replace every browser-native `<select>` in the application, including fields in forms, filters and management screens.
- Support keyboard navigation, focus/disabled states, selected values, outside-click/Escape handling, and responsive light/dark styling.
- Add contextual search and filters to user/access-management and facility-management lists where useful.

### Phase 6 — Inbox, messaging, profiles and appearance
- Add search to the conversation/notification lists and contextual Inbox filters.
- Add search/filter controls to announcements and other relevant communication lists.
- Continue the agreed shared ticket, private Reporter–Manager and internal Manager–Repairer conversation design, plus approved attachment support.
- Refine profile, appearance, notification and mobile conversation experiences.

### Phase 7 — Final polish and verification
- Confirm that all relevant list screens have consistent search/filter placement and no browser-native dropdowns remain.
- Verify zero manual page Refresh controls, automatic data revalidation, all three roles, permissions, error/loading states, desktop/mobile layouts, keyboard accessibility and light/dark themes.
- Run lint, automated tests and production builds; perform isolated development-data browser checks before any release review.

### Shared interaction rules
- Search and filters belong directly above the list they control, never in the global navbar.
- On mobile, search uses the available width and filters open in a FacilityFix-styled bottom sheet.
- Dropdowns must be FacilityFix-owned components everywhere; no native browser/OS select menus.
- No manual page Refresh buttons. Keep purpose-specific controls such as “Load older”, “Clear filters”, “View all”, and error-recovery actions.
- Automatic updates must be resource-specific and must not reload the entire application.
