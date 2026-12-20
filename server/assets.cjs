const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const root = resolve(__dirname, "..");
const read = (name) => readFileSync(resolve(root, name));
const html = read("index.html").toString();
const assets = [
  "index.html",
  "icon-512.png",
  ...html.matchAll(/(?:src|href)="([\w@./-]+)"/g),
].map((m) => (typeof m === "string" ? m : m[1]));
module.exports = { read, assets: [...new Set(assets)] };
