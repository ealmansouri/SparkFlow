const { assets, read } = require("./assets.cjs");
const { createHash } = require("node:crypto");
const { writeFileSync } = require("node:fs");
const hash = createHash("sha256");
for (const name of [...assets, "sw.js"]) {
  const file = read(name);
  hash
    .update(name)
    .update(
      /\.(png|woff2)$/.test(name)
        ? file
        : file.toString().replaceAll("\r\n", "\n"),
    );
}
writeFileSync(
  "dist/precache.js",
  "const version = " +
    JSON.stringify(hash.digest("hex")) +
    ";\nconst assets = " +
    JSON.stringify(assets, null, 2) +
    ";\n",
);
