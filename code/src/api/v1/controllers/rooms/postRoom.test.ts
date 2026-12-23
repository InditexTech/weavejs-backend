// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/no-unused-vars */
import test, { beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

const TX = { id: "tx" };

const getRoom = mock.fn(async (..._args: unknown[]): Promise<unknown> => null);
const createRoom = mock.fn(async (..._args: unknown[]) => ({ roomId: "r1" }));
const createRoomUser = mock.fn(async (..._args: unknown[]) => ({
  roomId: "r1",
  role: "owner",
}));

mock.module("@/database/controllers/room.js", {
  namedExports: { getRoom, createRoom },
});
mock.module("@/database/controllers/room-user.js", {
  namedExports: { createRoomUser },
});
mock.module("@/database/database.js", {
  namedExports: {
    getDatabaseInstance: () => ({
      transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(TX),
    }),
  },
});

const { postRoomController } = await import("./postRoom.ts");

beforeEach(() => {
  for (const m of [getRoom, createRoom, createRoomUser]) m.mock.resetCalls();
  getRoom.mock.mockImplementation(async () => null);
  createRoomUser.mock.mockImplementation(async () => ({
    roomId: "r1",
    role: "owner",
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
  await postRoomController()(
    {
      body: {
        roomId: "r1",
        name: "n",
        kind: "room",
        status: "active",
        ...extra,
      },
      session: { user: { id: "u1" } },
    } as never,
    res as never,
  );
  return { status, payload: payload as Record<string, unknown> };
};

test("creates the room and the owner in one transaction without any acknowledgement fields", async () => {
  const { status } = await call();
  assert.equal(status, 201);
  assert.equal(
    (createRoom.mock.calls[0]!.arguments[1] as { transaction: unknown })
      .transaction,
    TX,
  );
  const [roomUser, options] = createRoomUser.mock.calls[0]!.arguments as [
    Record<string, unknown>,
    { transaction: unknown },
  ];
  assert.equal(roomUser.userId, "u1");
  assert.equal(roomUser.role, "owner");
  assert.equal(options.transaction, TX);
});

test("the old acknowledgement fields are ignored", async () => {
  const { status } = await call({
    acceptedPersonalDataNotice: false,
    noticeVersion: "v9",
  });
  assert.equal(status, 201);
  assert.equal(createRoom.mock.callCount(), 1);
});

test("an existing room is a 409 and writes nothing", async () => {
  getRoom.mock.mockImplementation(async () => ({ roomId: "r1" }));
  const { status } = await call();
  assert.equal(status, 409);
  assert.equal(createRoom.mock.callCount(), 0);
  assert.equal(createRoomUser.mock.callCount(), 0);
});

test("a failed membership write is a 500", async () => {
  createRoomUser.mock.mockImplementation(async () => {
    throw new Error("boom");
  });
  const { status } = await call();
  assert.equal(status, 500);
});
