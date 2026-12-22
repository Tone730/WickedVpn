const MAX_FRAME = 64 * 1024; // v0.6.0: OpenVPN configs >16K must save
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

function encodeFrame(value) {
  const payload = Buffer.from(JSON.stringify(value), "utf8");
  if (payload.length === 0 || payload.length > MAX_FRAME) {
    throw new Error("REQUEST_TOO_LARGE");
  }
  const header = Buffer.alloc(4);
  header.writeInt32LE(payload.length, 0);
  return Buffer.concat([header, payload]);
}

function decodeFrame(frame) {
  if (!Buffer.isBuffer(frame) || frame.length < 4) {
    throw new Error("INVALID_SERVICE_FRAME");
  }
  const length = frame.readInt32LE(0);
  if (length <= 0 || length > MAX_FRAME || frame.length !== length + 4) {
    throw new Error("INVALID_SERVICE_FRAME");
  }
  let value;
  try {
    value = JSON.parse(utf8Decoder.decode(frame.subarray(4)));
  } catch {
    throw new Error("INVALID_SERVICE_RESPONSE");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("INVALID_SERVICE_RESPONSE");
  }
  return value;
}

module.exports = { MAX_FRAME, encodeFrame, decodeFrame };
