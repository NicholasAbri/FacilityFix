const test = require("node:test");
const assert = require("node:assert/strict");

const {
  canAccessTicketConversation,
} = require("./ticketConversationAccess");

const reporterId = "64a000000000000000000001";
const repairerId = "64a000000000000000000002";
const otherRepairerId = "64a000000000000000000003";
const managerId = "64a000000000000000000004";
const ticket = {
  reporter: reporterId,
  assignedRepairer: repairerId,
};

test("Manager can access both conversation types for a ticket", () => {
  assert.equal(canAccessTicketConversation(ticket, { _id: managerId, role: "manager" }, "public"), true);
  assert.equal(canAccessTicketConversation(ticket, { _id: managerId, role: "manager" }, "internal"), true);
});

test("Reporter can access the public conversation on their own ticket", () => {
  assert.equal(canAccessTicketConversation(ticket, { _id: reporterId, role: "reporter" }, "public"), true);
});

test("Reporter cannot access internal discussions", () => {
  assert.equal(canAccessTicketConversation(ticket, { _id: reporterId, role: "reporter" }, "internal"), false);
});

test("Reporter cannot access another Reporter's ticket", () => {
  assert.equal(canAccessTicketConversation(ticket, { _id: "64a000000000000000000005", role: "reporter" }, "public"), false);
});

test("Currently assigned Repairer can access both conversation types", () => {
  assert.equal(canAccessTicketConversation(ticket, { _id: repairerId, role: "repairer" }, "public"), true);
  assert.equal(canAccessTicketConversation(ticket, { _id: repairerId, role: "repairer" }, "internal"), true);
});

test("Former or unrelated Repairer loses access after reassignment", () => {
  assert.equal(canAccessTicketConversation(ticket, { _id: otherRepairerId, role: "repairer" }, "public"), false);
  assert.equal(canAccessTicketConversation(ticket, { _id: otherRepairerId, role: "repairer" }, "internal"), false);
});

test("Repairer cannot access a ticket that is currently unassigned", () => {
  assert.equal(canAccessTicketConversation({ ...ticket, assignedRepairer: null }, { _id: repairerId, role: "repairer" }, "internal"), false);
});

test("Unknown roles and conversation types are denied", () => {
  assert.equal(canAccessTicketConversation(ticket, { _id: managerId, role: "visitor" }, "public"), false);
  assert.equal(canAccessTicketConversation(ticket, { _id: managerId, role: "manager" }, "private"), false);
});

test("Missing ticket or user is denied", () => {
  assert.equal(canAccessTicketConversation(null, { _id: managerId, role: "manager" }, "public"), false);
  assert.equal(canAccessTicketConversation(ticket, null, "public"), false);
});
