// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/no-unused-vars */
import test, { beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

const TX = { id: "tx" };
let noticeConfig = { required: true, acceptedVersions: ["v1"] };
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
const createNoticeAcceptance = mock.fn(async (..._args: unknown[]) => ({}));

mock.module("@/config/notice.js", {
  namedExports: { getNoticeConfig: () => noticeConfig },
});
mock.module("@/database/controllers/room.js", { namedExports: { getRoom } });
mock.module("@/database/controllers/room-access.js", {
  namedExports: { getRoomAccess },
});
mock.module("@/database/controllers/room-user.js", {
  namedExports: { getRoomUser, createRoomUser },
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

const { putRoomAccessController } = await import("./putRoomAccess.ts");

beforeEach(() => {
  noticeConfig = { required: true, acceptedVersions: ["v1"] };
  existingMember = null;
  for (const m of [
    getRoomAccess,
    getRoom,
    getRoomUser,
    createRoomUser,
    createNoticeAcceptance,
  ])
    m.mock.resetCalls();
  createRoomUser.mock.mockImplementation(async () => ({
    roomId: "r1",
    userId: "u1",
    role: "user",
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

const accepted = { acceptedPersonalDataNotice: true, noticeVersion: "v1" };

test("new member without acceptance is a 400 and does not join", async () => {
  const { status, payload } = await call({});
  assert.equal(status, 400);
  assert.equal(payload.code, "NOTICE_NOT_ACCEPTED");
  assert.equal(createRoomUser.mock.callCount(), 0);
  assert.equal(createNoticeAcceptance.mock.callCount(), 0);
});

test("existing member without acceptance is also a 400", async () => {
  existingMember = { roomId: "r1", userId: "u1", role: "user" };
  const { status } = await call({});
  assert.equal(status, 400);
  assert.equal(createNoticeAcceptance.mock.callCount(), 0);
});

test("unknown version is a 400 with a distinct code", async () => {
  const { status, payload } = await call({
    acceptedPersonalDataNotice: true,
    noticeVersion: "v9",
  });
  assert.equal(status, 400);
  assert.equal(payload.code, "NOTICE_VERSION_NOT_ACCEPTED");
  assert.equal(createRoomUser.mock.callCount(), 0);
});

test("accepted join adds the member and one join record in one transaction", async () => {
  const { status } = await call(accepted);
  assert.equal(status, 200);
  assert.equal(createRoomUser.mock.callCount(), 1);
  assert.equal(createNoticeAcceptance.mock.callCount(), 1);
  const [data, options] = createNoticeAcceptance.mock.calls[0]!.arguments as [
    Record<string, unknown>,
    { transaction: unknown },
  ];
  assert.equal(data.userId, "u1");
  assert.equal(data.roomId, "r1");
  assert.equal(data.action, "join");
  assert.equal(data.noticeVersion, "v1");
  assert.equal(options.transaction, TX);
  assert.equal(
    (createRoomUser.mock.calls[0]!.arguments[1] as { transaction: unknown })
      .transaction,
    TX,
  );
});

test("an existing member re-joining gets 200 and no record", async () => {
  existingMember = { roomId: "r1", userId: "u1", role: "user" };
  const { status, payload } = await call(accepted);
  assert.equal(status, 200);
  assert.deepEqual(payload, existingMember);
  assert.equal(createRoomUser.mock.callCount(), 0);
  assert.equal(createNoticeAcceptance.mock.callCount(), 0);
});

test("the same user joining two rooms writes two records", async () => {
  await call(accepted);
  getRoomAccess.mock.mockImplementationOnce(async () => ({
    id: "a2",
    roomId: "r2",
    code: "code",
    validUntilUTC: future(),
  }));
  await call(accepted);
  assert.equal(createNoticeAcceptance.mock.callCount(), 2);
  const rooms = createNoticeAcceptance.mock.calls.map(
    (c) => (c.arguments[0] as { roomId: string }).roomId,
  );
  assert.deepEqual(rooms, ["r1", "r2"]);
});

test("a failed membership write leaves no acceptance record", async () => {
  createRoomUser.mock.mockImplementation(async () => {
    throw new Error("boom");
  });
  const { status } = await call(accepted);
  assert.equal(status, 500);
  assert.equal(createNoticeAcceptance.mock.callCount(), 0);
});

test("enforcement off without fields joins and records nothing", async () => {
  noticeConfig = { required: false, acceptedVersions: [] };
  const { status } = await call({});
  assert.equal(status, 200);
  assert.equal(createRoomUser.mock.callCount(), 1);
  assert.equal(createNoticeAcceptance.mock.callCount(), 0);
});
