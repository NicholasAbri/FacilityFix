# FacilityFix
Building maintenance ticketing system.
Codetrain Innovation Challenge — in development

FacilityFix is a web application for reporting and tracking building maintenance issues. It is designed around controlled reporting access and a manager-led maintenance workflow.
Problem Statement
Building maintenance issues are sometimes reported but not properly tracked, leading to delayed repairs and unresolved problems.


Proposed Solution
FacilityFix provides a system for authorized users to report maintenance issues and track their progress until they are resolved.
Technology Stack
- Frontend: React, Vite, React Router
- Backend: Node.js, Express.js
- Database: MongoDB with Mongoose
- Authentication: JSON Web Tokens (JWT)
- Password hashing: bcryptjs


Current Features
The following features have been implemented and tested during development:
- Manager login and reporter login.
- Password hashing and JWT-based authentication.
- Manager-controlled reporter authorization.
- Reporter registration is restricted to email addresses that have active authorization.
- Managers can view reporter authorizations, revoke access, and reactivate access.
- Reporters can create maintenance tickets while their reporting authorization is active.
- Tickets receive a generated reference number and are stored in MongoDB.
- Ticket retrieval is role-aware: managers can view all tickets, reporters can view their own tickets, and repairers can retrieve tickets assigned to them.
- Unauthenticated ticket requests are rejected.
- Reporters cannot submit tickets using a manager account.
- Reporter urgency choices are Not urgent, Needs attention soon, and Urgent.
- The reporter interface includes My Tickets and a ticket count/status summary.
- The manager workspace includes reporter access management and a list of maintenance tickets.
- Reporter ticket editing is intended to be allowed only while a ticket is in Submitted status. Verify the edit workflow in the current local build before treating this feature as complete.


Roles
Manager
- Log in to the manager workspace.
- View maintenance tickets across the facility.
- Authorize a reporter's email address.
- Revoke or restore reporter authorization.
Ticket priority management, repairer assignment, manager edits with a change history, and resolution approval are planned enhancements and are not yet complete.


Reporter
- Register after the manager authorizes the reporter's email address.
- Log in to the application.
- Submit maintenance tickets while authorization is active.
- View tickets associated with their account.
- View ticket counts and statuses.
- Edit a ticket only while it remains in Submitted status, if the latest edit implementation has been verified in the local build.


Repairer
A repairer role is defined in the authentication and ticket-access foundation. The full workflow for creating repairer accounts, assigning jobs, updating work status, and recording completion remains to be implemented.


Ticket Urgency
Reporters choose how quickly an issue appears to need attention:
- Not urgent: The issue can wait and does not appear to create an immediate safety concern.
- Needs attention soon: The issue is affecting normal use or could worsen if left unattended.
- Urgent: The issue may involve a safety concern, serious damage, or major disruption.
Urgency is the reporter's assessment. Priority is a separate manager-controlled assessment planned for the maintenance workflow.


Ticket Statuses
The ticket model defines the following statuses:
1. Submitted — the report has been received.
2. In Progress — maintenance work has started.
3. Work Completed — the repairer has reported completion.
4. Resolved — the Manager has confirmed resolution.
5. Rejected — the Manager has rejected an unassigned, never-assigned submission with a recorded reason.
6. Cancelled — the Reporter cancelled an eligible unassigned submission, or the Manager stopped work on an In-Progress job with a recorded reason.
The full manager/repairer status-transition workflow is still planned work; defining the statuses in the model does not mean all status controls have been implemented.


Project Structure
FacilityFix/
├── client/
│   ├── src/
│   │   ├── pages/
│   │   ├── App.jsx
│   │   ├── App.css
│   │   └── main.jsx
│   └── package.json
├── server/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── scripts/
│   ├── server.js
│   └── package.json
└── README.md


Requirements
- Node.js and npm
- MongoDB Atlas or another reachable MongoDB deployment
- Git
- A modern web browser
Local Setup
1. Get the code
git clone https://github.com/NicholasAbri/FacilityFix.git
cd FacilityFix
2. Configure the backend
cd server
npm install
Create a server/.env file with the following configuration. Use your own MongoDB connection string and a strong, private JWT secret:
PORT=5000
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_private_jwt_secret
Generate a JWT secret locally if needed:
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
To create the initial manager account, temporarily add these values to server/.env:
INITIAL_MANAGER_NAME=Facility Manager
INITIAL_MANAGER_EMAIL=your-manager-email@example.com
INITIAL_MANAGER_PASSWORD=use-a-strong-password-of-at-least-12-characters
Then run the one-time setup script from the server directory:
node scripts/createManager.js
After the script confirms the manager account was created, remove the three INITIAL_MANAGER_... entries from .env. Do not commit .env or share its contents.

Start the backend:
npm run dev
The API is expected to run at http://localhost:5000.
3. Configure the frontend
Open a second terminal from the project root:
cd client
npm install
npm run dev
Open the local URL printed by Vite, normally http://localhost:5173.

Keep the backend and frontend terminals running during development.
API Endpoints
Protected endpoints require a valid token in this header:
Authorization: Bearer YOUR_JWT_TOKEN
Authentication
Method	Endpoint	Purpose	Access
POST	/api/auth/login	Log in and receive a token	Public endpoint
POST	/api/auth/register	Register an authorized reporter	Email must be actively authorized
GET	/api/auth/me	Get the current user's profile	Authenticated user


Reporter Authorization
Method	Endpoint	Purpose	Access
GET	/api/manager/reporters	List reporter authorizations	Manager
POST	/api/manager/reporters	Authorize or reactivate a reporter email	Manager
PATCH	/api/manager/reporters/:id/revoke	Revoke reporter authorization	Manager


Maintenance Tickets
Method	Endpoint	Purpose	Access
POST	/api/tickets	Create a maintenance ticket	Active, authenticated reporter
GET	/api/tickets	Retrieve tickets visible to the current role	Authenticated user; results filtered by role
PATCH	/api/tickets/:id	Edit an eligible ticket	Ticket owner, active reporter, status must be Submitted (verify against current local implementation)


Security and Development Notes
- Passwords should be stored as hashes, not plaintext.
- Keep server/.env out of version control.
- Do not paste database connection strings, JWT secrets, passwords, or bearer tokens into public issues or source files.
- Backend authorization is the security boundary; hiding a page in React is not sufficient by itself.
- The project is still under development. It has not yet completed the full repairer assignment, priority-management, status-transition, resolution-confirmation, deployment, or comprehensive user-testing work.
- Restrict MongoDB network access to the required addresses when practical; broad network access rules should not be used as a production configuration.
Planned MVP Work
- Complete and verify reporter ticket editing.
- Manager ticket corrections with a change history.
- Manager-controlled ticket priority.
- Repairer account creation and assignment.
- Complete status transitions from Submitted to Resolved.
- Photo uploads.
- Manager confirmation of work completion and resolution.
- Broader end-to-end testing, deployment, and usability improvements.
Repository
GitHub: NicholasAbri/FacilityFix