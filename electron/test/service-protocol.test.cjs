const test = require("node:test");
const assert = require("node:assert/strict");
const { encodeFrame, decodeFrame, MAX_FRAME } = require("../service-protocol.cjs");

test("round-trips a service response frame", () => {
  const response = { success: true, command: "status", status: { state: "disconnected" } };
  assert.deepEqual(decodeFrame(encodeFrame(response)), response);
});

test("rejects an empty, oversized, or truncated frame", () => {
  assert.throws(() => decodeFrame(Buffer.alloc(0)), /INVALID_SERVICE_FRAME/);
  const oversized = Buffer.alloc(4);
  oversized.writeInt32LE(MAX_FRAME + 1);
  assert.throws(() => decodeFrame(oversized), /INVALID_SERVICE_FRAME/);
  const truncated = Buffer.alloc(5);
  truncated.writeInt32LE(8);
  assert.throws(() => decodeFrame(truncated), /INVALID_SERVICE_FRAME/);
});

test("rejects trailing bytes after the declared frame", () => {
  const frame = encodeFrame({ success: true });
  assert.throws(() => decodeFrame(Buffer.concat([frame, Buffer.from([0])])), /INVALID_SERVICE_FRAME/);
});

test("rejects JSON primitives and arrays", () => {
  for (const value of ["null", "[]", "true", "42", "\"text\""]) {
    const payload = Buffer.from(value);
    const header = Buffer.alloc(4);
    header.writeInt32LE(payload.length);
    assert.throws(() => decodeFrame(Buffer.concat([header, payload])), /INVALID_SERVICE_RESPONSE/);
  }
});

test("rejects malformed JSON", () => {
  const payload = Buffer.from("{");
  const header = Buffer.alloc(4);
  header.writeInt32LE(payload.length);
  assert.throws(() => decodeFrame(Buffer.concat([header, payload])), /INVALID_SERVICE_RESPONSE/);
});

test("rejects oversized outbound requests", () => {
  assert.throws(() => encodeFrame({ data: "x".repeat(MAX_FRAME) }), /REQUEST_TOO_LARGE/);
});


test("rejects invalid UTF-8 instead of accepting replacement characters", () => {
  const payload = Buffer.from([0x7b, 0x22, 0x78, 0x22, 0x3a, 0x22, 0xc3, 0x28, 0x22, 0x7d]);
  const header = Buffer.alloc(4);
  header.writeInt32LE(payload.length);
  assert.throws(() => decodeFrame(Buffer.concat([header, payload])), /INVALID_SERVICE_RESPONSE/);
});
