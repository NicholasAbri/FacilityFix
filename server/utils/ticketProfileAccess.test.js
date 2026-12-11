const test = require("node:test");
const assert = require("node:assert/strict");

const { canViewTicketParticipantProfile } = require("./ticketProfileAccess");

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
