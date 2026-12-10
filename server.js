// FakeTube global chat + site host. No dependencies. Run: node server.js
const http = require("http"), fs = require("fs"), path = require("path");
const PORT = process.env.PORT || 3000;
const FILE = path.join(__dirname, "chat.json");
let msgs = [];
try { msgs = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch (_) {}
const clients = new Set(), hits = new Map();

const BAD = /\b(?:fuck\w*|shit\w*|bitch\w*|nigg\w*|fag\w*|cunt|slut|whore|rape\w*)\b/gi;
const clean = (t) => String(t || "")
  .replace(/https?:\/\/\S+|www\.\S+/gi, "[link removed]")        // no links
  .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[removed]")               // no emails
  .replace(/\+?\d[\d\s().-]{6,}\d/g, "[removed]")                 // no phone numbers
  .replace(BAD, (m) => "*".repeat(m.length))
  .replace(/\s+/g, " ").trim().slice(0, 300);

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
}
function limited(ip) {
  const now = Date.now(), a = (hits.get(ip) || []).filter((t) => now - t < 60000);
  if (a.length && now - a[a.length - 1] < 1200) { hits.set(ip, a); return true; }
  if (a.length >= 15) { hits.set(ip, a); return true; }
  a.push(now); hits.set(ip, a); return false;
}
setInterval(() => { for (const c of clients) c.write(": ping\n\n"); }, 20000);
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (!v.some((t) => now - t < 60000)) hits.delete(k); }, 60000);

http.createServer((req, res) => {
  const url = req.url.split("?")[0];
  if (url.startsWith("/api/")) cors(res);
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }

  if (url === "/api/history") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(msgs.slice(-100)));
  }
  if (url === "/api/stream") {
    if (clients.size > 500) { res.writeHead(503); return res.end(); }
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    res.write(": hello\n\n"); clients.add(res);
    return req.on("close", () => clients.delete(res));
  }
  if (url === "/api/send" && req.method === "POST") {
    const ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
    if (limited(ip)) { res.writeHead(429); return res.end("slow down"); }
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 2048) req.destroy(); });
    req.on("end", () => {
      try {
        const j = JSON.parse(body);
        const text = clean(j.text); if (!text) { res.writeHead(400); return res.end("empty"); }
        const name = String(j.name || "").replace(/[^\w.\- ]/g, "").trim().slice(0, 20) || "guest";
        const m = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, cid: String(j.cid || "").slice(0, 24), text, t: Date.now() };
        msgs.push(m); if (msgs.length > 200) msgs = msgs.slice(-200);
        fs.writeFile(FILE, JSON.stringify(msgs), () => {});
        for (const c of clients) c.write("data: " + JSON.stringify(m) + "\n\n");
        res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(m));
      } catch (_) { res.writeHead(400); res.end("bad"); }
    });
    return;
  }
  if (url === "/" || url === "/index.html") {
    return fs.readFile(path.join(__dirname, "index.html"), (e, d) => {
      if (e) { res.writeHead(404); return res.end("index.html not found next to server.js"); }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(d);
    });
  }
  res.writeHead(404); res.end("Not found");
}).listen(PORT, () => console.log("FakeTube server on :" + PORT));
