// Zero-dependency SMTP sender for admin alerts (env-configured, OFF unless
// email/security notification toggle is on AND SMTP_* env is set).
// Supports implicit TLS (465) and STARTTLS (587). AUTH LOGIN when user set.
import { connect as netConnect } from "node:net";
import { connect as tlsConnect } from "node:tls";

export function buildSmtpMessage({ from, to, subject, text }) {
  const clean = v => String(v).replace(/[\r\n]+/g, " ").slice(0, 200);
  return [
    `From: ${clean(from)}`, `To: ${clean(to)}`, `Subject: ${clean(subject)}`,
    "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "",
    String(text).replace(/\r?\n/g, "\r\n").replace(/^\./gm, ".."), ".", "",
  ].join("\r\n");
}

function session(socket) {
  let buf = "", waiters = [];
  socket.on("data", d => {
    buf += d.toString("utf8");
    // SMTP replies end with "<code> " line (not "<code>-")
    if (/(^|\r\n)\d{3} [^\r\n]*\r\n$/.test(buf) || /^\d{3} [^\r\n]*\r\n$/.test(buf)) {
      const reply = buf; buf = "";
      waiters.splice(0).forEach(w => w(reply));
    }
  });
  return {
    read: () => new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("SMTP timeout")), 15000);
      waiters.push(r => { clearTimeout(t); resolve(r); });
    }),
    write: line => socket.write(line + "\r\n"),
  };
}
const expect = (reply, codes) => {
  const code = Number(reply.slice(0, 3));
  if (!codes.includes(code)) throw new Error("SMTP error: " + reply.trim().slice(0, 120));
  return reply;
};

export async function sendSmtp(cfg, { subject, text }) {
  if (!cfg) throw new Error("SMTP not configured");
  let socket = cfg.secure
    ? tlsConnect({ host: cfg.host, port: cfg.port, servername: cfg.host })
    : netConnect({ host: cfg.host, port: cfg.port });
  await new Promise((resolve, reject) => {
    socket.once(cfg.secure ? "secureConnect" : "connect", resolve);
    socket.once("error", reject);
    setTimeout(() => reject(new Error("SMTP connect timeout")), 15000);
  });
  try {
    let s = session(socket);
    expect(await s.read(), [220]);
    s.write("EHLO wicked-vpn"); expect(await s.read(), [250]);
    if (!cfg.secure) {
      s.write("STARTTLS"); expect(await s.read(), [220]);
      socket = tlsConnect({ socket, servername: cfg.host });
      await new Promise((resolve, reject) => {
        socket.once("secureConnect", resolve); socket.once("error", reject);
      });
      s = session(socket);
      s.write("EHLO wicked-vpn"); expect(await s.read(), [250]);
    }
    if (cfg.user) {
      s.write("AUTH LOGIN"); expect(await s.read(), [334]);
      s.write(Buffer.from(cfg.user).toString("base64")); expect(await s.read(), [334]);
      s.write(Buffer.from(cfg.pass || "").toString("base64")); expect(await s.read(), [235]);
    }
    s.write(`MAIL FROM:<${cfg.from}>`); expect(await s.read(), [250]);
    s.write(`RCPT TO:<${cfg.to}>`); expect(await s.read(), [250, 251]);
    s.write("DATA"); expect(await s.read(), [354]);
    socket.write(buildSmtpMessage({ from: cfg.from, to: cfg.to, subject, text }));
    expect(await s.read(), [250]);
    s.write("QUIT");
    return { ok: true };
  } finally { socket.destroy(); }
}
