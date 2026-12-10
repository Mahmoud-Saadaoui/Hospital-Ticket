#!/usr/bin/env node
// SMTP sink for the end-to-end smoke test (T52). It accepts every message
// (any AUTH, no TLS), keeps it in memory, and serves it over HTTP so the test
// can read the verification link. Test use only: never point a real
// deployment's EMAIL_HOST at it.
//
//   node e2e/smtp-sink.js            # SMTP_PORT=2525 HTTP_PORT=8025 SINK_HOST=127.0.0.1
//
// HTTP API:
//   GET    /messages?to=<address>    → { messages: [{ to, subject, text, html, receivedAt }] }
//   DELETE /messages                 → clears the inbox
//   GET    /health                   → { status: "ok" }
//
// No dependency: the SMTP subset nodemailer needs (EHLO, AUTH PLAIN/LOGIN,
// MAIL, RCPT, DATA, RSET, NOOP, QUIT) and a small MIME decoder.
const net = require("node:net");
const http = require("node:http");

const MAX_MESSAGE_BYTES = 5 * 1024 * 1024;
const MAX_MESSAGES = 500;

// --- MIME decoding ----------------------------------------------------------

const decodeQuotedPrintable = (input) => {
  const bytes = [];
  const text = input.replace(/=\r?\n/g, "");
  for (let i = 0; i < text.length; i += 1) {
    const hex = text.slice(i + 1, i + 3);
    if (text[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(hex)) {
      bytes.push(parseInt(hex, 16));
      i += 2;
    } else {
      bytes.push(...Buffer.from(text[i], "utf8"));
    }
  }
  return Buffer.from(bytes).toString("utf8");
};

const decodeBody = (body, encoding) => {
  switch ((encoding || "").trim().toLowerCase()) {
    case "base64":
      return Buffer.from(body.replace(/\s+/g, ""), "base64").toString("utf8");
    case "quoted-printable":
      return decodeQuotedPrintable(body);
    default:
      return body;
  }
};

// RFC 2047 encoded words, e.g. =?UTF-8?Q?Confirm_your_email?=
const decodeWords = (value) =>
  value
    .replace(/\?=\s+=\?/g, "?==?")
    .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, charset, kind, text) =>
      kind.toUpperCase() === "B"
        ? Buffer.from(text, "base64").toString("utf8")
        : decodeQuotedPrintable(text.replace(/_/g, " "))
    );

const parseHeaders = (block) => {
  const headers = {};
  for (const line of block.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const index = line.indexOf(":");
    if (index > 0) headers[line.slice(0, index).trim().toLowerCase()] = line.slice(index + 1).trim();
  }
  return headers;
};

const splitEntity = (raw) => {
  const match = /\r?\n\r?\n/.exec(raw);
  if (!match) return { headers: parseHeaders(raw), body: "" };
  return {
    headers: parseHeaders(raw.slice(0, match.index)),
    body: raw.slice(match.index + match[0].length),
  };
};

const collectParts = (raw, out) => {
  const { headers, body } = splitEntity(raw);
  const contentType = headers["content-type"] || "text/plain";
  const boundary = /boundary="?([^";]+)"?/i.exec(contentType)?.[1];
  if (/^multipart\//i.test(contentType) && boundary) {
    const parts = body.split(`--${boundary}`).slice(1);
    for (const part of parts) {
      if (part.startsWith("--")) break;
      collectParts(part.replace(/^\r?\n/, ""), out);
    }
    return;
  }
  const decoded = decodeBody(body, headers["content-transfer-encoding"]);
  if (/^text\/html/i.test(contentType)) out.html += decoded;
  else if (/^text\/plain/i.test(contentType)) out.text += decoded;
};

const parseMessage = (raw) => {
  const { headers } = splitEntity(raw);
  const out = { text: "", html: "" };
  collectParts(raw, out);
  return { subject: decodeWords(headers.subject || ""), ...out };
};

// --- SMTP server -------------------------------------------------------------

const createSmtpServer = (inbox) =>
  net.createServer((socket) => {
    socket.setEncoding("utf8");
    let buffer = "";
    let state = "command";
    let envelope = { from: null, to: [] };
    let data = "";
    const reply = (line) => socket.write(`${line}\r\n`);

    const handleCommand = (line) => {
      const [verb] = line.split(" ");
      const upper = verb.toUpperCase();
      if (state === "auth-plain") {
        state = "command";
        return reply("235 2.7.0 Authentication successful");
      }
      if (state === "auth-login-user") {
        state = "auth-login-pass";
        return reply("334 UGFzc3dvcmQ6");
      }
      if (state === "auth-login-pass") {
        state = "command";
        return reply("235 2.7.0 Authentication successful");
      }
      switch (upper) {
        case "EHLO":
          return socket.write("250-smtp-sink\r\n250-AUTH PLAIN LOGIN\r\n250 SIZE 5242880\r\n");
        case "HELO":
          return reply("250 smtp-sink");
        case "AUTH": {
          const [, mechanism = "", initial] = line.split(" ");
          if (mechanism.toUpperCase() === "PLAIN") {
            if (initial) return reply("235 2.7.0 Authentication successful");
            state = "auth-plain";
            return reply("334 ");
          }
          if (mechanism.toUpperCase() === "LOGIN") {
            state = initial ? "auth-login-pass" : "auth-login-user";
            return reply(initial ? "334 UGFzc3dvcmQ6" : "334 VXNlcm5hbWU6");
          }
          return reply("504 5.5.4 Unrecognized authentication type");
        }
        case "MAIL":
          envelope = { from: line.slice(line.indexOf(":") + 1).trim(), to: [] };
          return reply("250 2.1.0 OK");
        case "RCPT": {
          const address = /<([^>]*)>/.exec(line)?.[1] || line.slice(line.indexOf(":") + 1).trim();
          envelope.to.push(address.toLowerCase());
          return reply("250 2.1.5 OK");
        }
        case "DATA":
          if (!envelope.to.length) return reply("503 5.5.1 RCPT first");
          state = "data";
          data = "";
          return reply("354 End data with <CR><LF>.<CR><LF>");
        case "RSET":
          envelope = { from: null, to: [] };
          return reply("250 2.0.0 OK");
        case "NOOP":
          return reply("250 2.0.0 OK");
        case "QUIT":
          reply("221 2.0.0 Bye");
          return socket.end();
        default:
          return reply("502 5.5.2 Command not implemented");
      }
    };

    const finishData = () => {
      const raw = data.replace(/\r\n\.\./g, "\r\n.").replace(/^\.\./, ".");
      let parsed;
      try {
        parsed = parseMessage(raw);
      } catch {
        parsed = { subject: "", text: raw, html: "" };
      }
      inbox.push({ to: envelope.to, ...parsed, receivedAt: new Date().toISOString() });
      if (inbox.length > MAX_MESSAGES) inbox.splice(0, inbox.length - MAX_MESSAGES);
      envelope = { from: null, to: [] };
      state = "command";
      reply(`250 2.0.0 OK queued as ${inbox.length}`);
    };

    socket.on("data", (chunk) => {
      buffer += chunk;
      while (buffer) {
        if (state === "data") {
          // Search the whole message so far: TCP can split "\r\n.\r\n"
          // across chunks. The leading "\r\n" matches an empty body too.
          data += buffer;
          buffer = "";
          const end = `\r\n${data}`.indexOf("\r\n.\r\n");
          if (end === -1) {
            if (data.length > MAX_MESSAGE_BYTES) {
              reply("552 5.3.4 Message too big");
              socket.destroy();
            }
            return;
          }
          buffer = data.slice(end + 3);
          data = data.slice(0, Math.max(0, end - 2));
          finishData();
          continue;
        }
        const end = buffer.indexOf("\r\n");
        if (end === -1) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        handleCommand(line);
      }
    });
    socket.on("error", () => {});
    reply("220 smtp-sink ESMTP ready");
  });

// --- HTTP API ------------------------------------------------------------------

const createHttpServer = (inbox) =>
  http.createServer((req, res) => {
    const url = new URL(req.url, "http://sink");
    const send = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === "/health" && req.method === "GET") return send(200, { status: "ok" });
    if (url.pathname !== "/messages") return send(404, { error: "not found" });
    if (req.method === "DELETE") {
      inbox.length = 0;
      return send(200, { messages: [] });
    }
    if (req.method !== "GET") return send(405, { error: "method not allowed" });
    const to = url.searchParams.get("to")?.toLowerCase();
    return send(200, { messages: to ? inbox.filter((m) => m.to.includes(to)) : inbox });
  });

const listen = (server, port, host) =>
  new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve(server.address().port));
  });

// Ports 0 pick free ports. Returns the bound ports and a stop function.
const startSmtpSink = async ({ smtpPort = 0, httpPort = 0, host = "127.0.0.1" } = {}) => {
  const inbox = [];
  const smtp = createSmtpServer(inbox);
  const api = createHttpServer(inbox);
  const boundSmtp = await listen(smtp, smtpPort, host);
  const boundHttp = await listen(api, httpPort, host);
  return {
    smtpPort: boundSmtp,
    httpPort: boundHttp,
    stop: () =>
      Promise.all([
        new Promise((resolve) => smtp.close(() => resolve())),
        new Promise((resolve) => api.close(() => resolve())),
      ]),
  };
};

module.exports = { startSmtpSink, parseMessage };

if (require.main === module) {
  startSmtpSink({
    smtpPort: Number(process.env.SMTP_PORT) || 2525,
    httpPort: Number(process.env.HTTP_PORT) || 8025,
    host: process.env.SINK_HOST || "127.0.0.1",
  }).then(({ smtpPort, httpPort }) => {
    console.log(`smtp-sink: SMTP on ${smtpPort}, HTTP on ${httpPort}`);
  });
}
