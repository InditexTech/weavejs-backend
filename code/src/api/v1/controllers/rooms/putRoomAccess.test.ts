// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/no-unused-vars */
import test, { beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

const TX = { id: "tx" };
let existingMember: unknown = null;

const future = () => new Date(Date.now() + 60_000);
const getRoomAccess = mock.fn(async (..._args: unknown[]) => ({
  id: "a1",
  roomId: "r1",
  code: "code",
  validUntilUTC: future(),
}));
const getRoom = mock.fn(async (..._args: unknown[]) => ({ roomId: "r1" }));
const getRoomUser = mock.fn(async (..._args: unknown[]) => existingMember);
const createRoomUser = mock.fn(async (..._args: unknown[]) => ({
  roomId: "r1",
  userId: "u1",
  role: "user",
}));

mock.module("@/database/controllers/room.js", { namedExports: { getRoom } });
mock.module("@/database/controllers/room-access.js", {
  namedExports: { getRoomAccess },
});
mock.module("@/database/controllers/room-user.js", {
  namedExports: { getRoomUser, createRoomUser },
});
mock.module("@/database/database.js", {
  namedExports: {
    getDatabaseInstance: () => ({
      transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(TX),
    }),
  },
});

const { putRoomAccessController } = await import("./putRoomAccess.ts");

beforeEach(() => {
  existingMember = null;
  for (const m of [getRoomAccess, getRoom, getRoomUser, createRoomUser])
    m.mock.resetCalls();
  createRoomUser.mock.mockImplementation(async () => ({
    roomId: "r1",
    userId: "u1",
    role: "user",
  }));
});

const call = async (extra: Record<string, unknown> = {}) => {
  let status = 200;
  let payload: unknown;
  const res = {
    status(code: number) {
      status = code;
      return res;
    },
    json(p: unknown) {
      payload = p;
      return res;
    },
  };
  await putRoomAccessController()(
    {
      params: { accessId: "a1" },
      body: { accessCode: "code", ...extra },
      session: { user: { id: "u1" } },
    } as never,
    res as never,
  );
  return { status, payload: payload as Record<string, unknown> };
};

test("a non-member joins as user in one transaction without any acknowledgement fields", async () => {
  const { status } = await call();
  assert.equal(status, 200);
  const [data, options] = createRoomUser.mock.calls[0]!.arguments as [
    Record<string, unknown>,
    { transaction: unknown },
  ];
  assert.equal(data.userId, "u1");
  assert.equal(data.role, "user");
  assert.equal(options.transaction, TX);
});

test("the old acknowledgement fields are ignored", async () => {
  const { status } = await call({
    acceptedPersonalDataNotice: false,
    noticeVersion: "v9",
  });
  assert.equal(status, 200);
  assert.equal(createRoomUser.mock.callCount(), 1);
});

test("an existing member gets 200 with the existing membership and nothing is written", async () => {
  existingMember = { roomId: "r1", userId: "u1", role: "owner" };
  const { status, payload } = await call();
  assert.equal(status, 200);
  assert.equal(payload.role, "owner");
  assert.equal(createRoomUser.mock.callCount(), 0);
});

test("a wrong access code is a 403 and does not join", async () => {
  const { status } = await call({ accessCode: "other" });
  assert.equal(status, 403);
  assert.equal(createRoomUser.mock.callCount(), 0);
});

test("an expired link is a 403 and does not join", async () => {
  getRoomAccess.mock.mockImplementationOnce(async () => ({
    id: "a1",
    roomId: "r1",
    code: "code",
    validUntilUTC: new Date(Date.now() - 60_000),
  }));
  const { status } = await call();
  assert.equal(status, 403);
  assert.equal(createRoomUser.mock.callCount(), 0);
});

test("a failed membership write is a 500", async () => {
  createRoomUser.mock.mockImplementation(async () => {
    throw new Error("boom");
  });
  const { status } = await call();
  assert.equal(status, 500);
});
