const test = require("node:test");
const assert = require("node:assert/strict");

const {
  canViewTicketParticipantProfile,
  serializeTicketParticipantProfile,
} = require("./ticketProfileAccess");

const managerId = "manager-user";
const reporterId = "reporter-user";
const repairerId = "repairer-user";
const anotherReporterId = "another-reporter";
const ticket = {
  reporter: reporterId,
  assignedRepairer: repairerId,
};

test("Manager can view the Reporter profile on a ticket", () => {
  assert.equal(
    canViewTicketParticipantProfile({
      user: { _id: managerId, role: "manager" },
      ticket,
      participantId: reporterId,
    }),
    true,
  );
});

test("Manager can view the assigned Repairer profile on a ticket", () => {
  assert.equal(
    canViewTicketParticipantProfile({
      user: { _id: managerId, role: "manager" },
      ticket,
      participantId: repairerId,
    }),
    true,
  );
});

test("Manager cannot view a profile unrelated to the ticket", () => {
  assert.equal(
    canViewTicketParticipantProfile({
      user: { _id: managerId, role: "manager" },
      ticket,
      participantId: anotherReporterId,
    }),
    false,
  );
});

test("Reporter can view a profile only from their own ticket", () => {
  assert.equal(
    canViewTicketParticipantProfile({
      user: { _id: reporterId, role: "reporter" },
      ticket,
      participantId: repairerId,
    }),
    true,
  );
});

test("Reporter cannot view another Reporter's ticket participant", () => {
  assert.equal(
    canViewTicketParticipantProfile({
      user: { _id: anotherReporterId, role: "reporter" },
      ticket,
      participantId: reporterId,
    }),
    false,
  );
});

test("Assigned Repairer can view the Reporter profile", () => {
  assert.equal(
    canViewTicketParticipantProfile({
      user: { _id: repairerId, role: "repairer" },
      ticket,
      participantId: reporterId,
    }),
    true,
  );
});

test("Repairer cannot view profiles for a ticket assigned to someone else", () => {
  assert.equal(
    canViewTicketParticipantProfile({
      user: { _id: "different-repairer", role: "repairer" },
      ticket,
      participantId: reporterId,
    }),
    false,
  );
});

test("Repairer cannot view an unassigned ticket's Reporter profile", () => {
  assert.equal(
    canViewTicketParticipantProfile({
      user: { _id: repairerId, role: "repairer" },
      ticket: { reporter: reporterId, assignedRepairer: null },
      participantId: reporterId,
    }),
    false,
  );
});

test("Ticket profile access rejects a missing participant ID", () => {
  assert.equal(
    canViewTicketParticipantProfile({
      user: { _id: managerId, role: "manager" },
      ticket,
      participantId: "",
    }),
    false,
  );
});

test("Manager profile previews include the participant email", () => {
  const profile = serializeTicketParticipantProfile({
    _id: reporterId,
    name: "A Reporter",
    username: "reporter",
    email: "reporter@example.test",
    role: "reporter",
    isActive: true,
    profilePhotoUrl: "https://example.test/reporter.png",
    passwordHash: "never-return-this",
  }, "manager");

  assert.equal(profile.email, "reporter@example.test");
  assert.equal(profile.name, "A Reporter");
  assert.equal(profile.role, "reporter");
  assert.equal(profile.username, "reporter");
  assert.equal(profile.profilePhotoUrl, "https://example.test/reporter.png");
  assert.equal(Object.hasOwn(profile, "passwordHash"), false);
});

test("Reporter profile previews do not expose participant email addresses", () => {
  const profile = serializeTicketParticipantProfile({
    _id: repairerId,
    name: "A Repairer",
    email: "repairer@example.test",
    role: "repairer",
  }, "reporter");

  assert.equal(profile.email, null);
});

test("Repairer profile previews do not expose participant email addresses", () => {
  const profile = serializeTicketParticipantProfile({
    _id: reporterId,
    name: "A Reporter",
    email: "reporter@example.test",
    role: "reporter",
  }, "repairer");

  assert.equal(profile.email, null);
});
