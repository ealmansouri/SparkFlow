const http = require("node:http");
const { extname } = require("node:path");
const { read, assets } = require("./assets.cjs");
const publicFiles = new Set([...assets, "sw.js", "dist/precache.js"]);
const types = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "application/javascript",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};
function createLocal(api) {
  return http.createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
    );
    res.setHeader("Cache-Control", "no-store");
    const host = "127.0.0.1:" + req.socket.localPort;
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== "http://" + host)
    ) {
      res.writeHead(403).end();
      return;
    }
    try {
      if (api && req.url.startsWith("/api/")) return await api(req, res);
      const path = req.url === "/" ? "index.html" : req.url.slice(1);
      if (req.method !== "GET" || !publicFiles.has(path))
        return res.writeHead(404).end();
      const content = read(path);
      res.writeHead(200, { "Content-Type": types[extname(path)] }).end(content);
    } catch {
      res.writeHead(500).end();
    }
  });
}
module.exports = { createLocal };
if (require.main === module) {
  const { join } = require("node:path");
  const folder = join(require("node:os").homedir(), ".sparkflow-pilot");
  const checkpoint = require("./vault.cjs").vault(folder);
  const team = require("./team.cjs").teamService(
    join(folder, "team.sqlite"),
    checkpoint,
  );
  const api = require("./wording.cjs").writingHandler(
    team.api,
    process.env.SPARKFLOW_AI === "1",
  );
  createLocal(api).listen(4173, "127.0.0.1", () =>
    console.log("SparkFlow http://127.0.0.1:4173/"),
  );
}
