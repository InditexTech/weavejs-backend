// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/no-unused-vars */
import test, { beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

const TX = { id: "tx" };
let noticeConfig = { required: true, acceptedVersions: ["v1"] };

const getRoom = mock.fn(async (..._args: unknown[]): Promise<unknown> => null);
const createRoom = mock.fn(async (..._args: unknown[]) => ({ roomId: "r1" }));
const createRoomUser = mock.fn(async (..._args: unknown[]) => ({
  roomId: "r1",
  role: "owner",
}));
const createNoticeAcceptance = mock.fn(async (..._args: unknown[]) => ({}));

mock.module("@/config/notice.js", {
  namedExports: { getNoticeConfig: () => noticeConfig },
});
mock.module("@/database/controllers/room.js", {
  namedExports: { getRoom, createRoom },
});
mock.module("@/database/controllers/room-user.js", {
  namedExports: { createRoomUser },
});
mock.module("@/database/controllers/notice-acceptance.js", {
  namedExports: { createNoticeAcceptance },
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
  noticeConfig = { required: true, acceptedVersions: ["v1"] };
  for (const m of [getRoom, createRoom, createRoomUser, createNoticeAcceptance])
    m.mock.resetCalls();
  createRoomUser.mock.mockImplementation(async () => ({
    roomId: "r1",
    role: "owner",
  }));
});

const call = async (extra: Record<string, unknown>) => {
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

const nothingWritten = () => {
  assert.equal(createRoom.mock.callCount(), 0);
  assert.equal(createRoomUser.mock.callCount(), 0);
  assert.equal(createNoticeAcceptance.mock.callCount(), 0);
};

test("missing flag is a 400 and writes nothing", async () => {
  const { status, payload } = await call({});
  assert.equal(status, 400);
  assert.equal(payload.code, "NOTICE_NOT_ACCEPTED");
  nothingWritten();
});

test("false flag is a 400 and writes nothing", async () => {
  const { status } = await call({
    acceptedPersonalDataNotice: false,
    noticeVersion: "v1",
  });
  assert.equal(status, 400);
  nothingWritten();
});

test("missing version is a 400 and writes nothing", async () => {
  const { status } = await call({ acceptedPersonalDataNotice: true });
  assert.equal(status, 400);
  nothingWritten();
});

test("unknown version is a 400 with a distinct code", async () => {
  const { status, payload } = await call({
    acceptedPersonalDataNotice: true,
    noticeVersion: "v9",
  });
  assert.equal(status, 400);
  assert.equal(payload.code, "NOTICE_VERSION_NOT_ACCEPTED");
  nothingWritten();
});

test("accepted create writes the room, owner and one create record in one transaction", async () => {
  const { status } = await call({
    acceptedPersonalDataNotice: true,
    noticeVersion: "v1",
  });
  assert.equal(status, 201);
  assert.equal(createNoticeAcceptance.mock.callCount(), 1);
  const [data, options] = createNoticeAcceptance.mock.calls[0]!.arguments as [
    Record<string, unknown>,
    { transaction: unknown },
  ];
  assert.equal(data.userId, "u1");
  assert.equal(data.roomId, "r1");
  assert.equal(data.action, "create");
  assert.equal(data.noticeVersion, "v1");
  assert.equal(options.transaction, TX);
  assert.equal(
    (createRoom.mock.calls[0]!.arguments[1] as { transaction: unknown })
      .transaction,
    TX,
  );
  assert.equal(
    (createRoomUser.mock.calls[0]!.arguments[1] as { transaction: unknown })
      .transaction,
    TX,
  );
});

test("a failed membership write leaves no acceptance record", async () => {
  createRoomUser.mock.mockImplementation(async () => {
    throw new Error("boom");
  });
  const { status } = await call({
    acceptedPersonalDataNotice: true,
    noticeVersion: "v1",
  });
  assert.equal(status, 500);
  assert.equal(createNoticeAcceptance.mock.callCount(), 0);
});

test("enforcement off without fields creates the room and no record", async () => {
  noticeConfig = { required: false, acceptedVersions: [] };
  const { status } = await call({});
  assert.equal(status, 201);
  assert.equal(createRoom.mock.callCount(), 1);
  assert.equal(createNoticeAcceptance.mock.callCount(), 0);
});

test("enforcement off with valid fields records the acceptance", async () => {
  noticeConfig = { required: false, acceptedVersions: ["v1"] };
  const { status } = await call({
    acceptedPersonalDataNotice: true,
    noticeVersion: "v1",
  });
  assert.equal(status, 201);
  assert.equal(createNoticeAcceptance.mock.callCount(), 1);
});
