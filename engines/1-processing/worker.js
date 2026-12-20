import { unzipSync } from "fflate";
import { XMLValidator, XMLParser } from "fast-xml-parser";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { tokens } from "../2-search/search.js";
function office(buf, ext) {
  let size = 0;
  const parts = unzipSync(buf, {
    filter: (f) => {
      if (
        !(ext === "docx"
          ? f.name === "word/document.xml"
          : /^ppt\/slides\/slide\d+\.xml$/.test(f.name))
      )
        return false;
      if ((size += f.originalSize) > 24e6)
        throw Error("Office content too large");
      return true;
    },
  });
  const reader = new XMLParser({
    preserveOrder: true,
    parseTagValue: false,
    trimValues: false,
  });
  return Object.keys(parts)
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .map((name) => {
      const xml = Buffer.from(parts[name]).toString();
      if (/<!DOCTYPE/i.test(xml) || XMLValidator.validate(xml) !== true)
        throw Error("Malformed Office XML");
      let result = "";
      function walk(nodes) {
        for (const node of nodes)
          for (const [key, value] of Object.entries(node)) {
            if (key === "#text") result += value;
            else if (Array.isArray(value)) {
              walk(value);
              if (/:(p|tab|br)$/.test(key)) result += " ";
            }
          }
      }
      walk(reader.parse(xml));
      return result;
    })
    .join("\n");
}
function pdf(buf) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uni-"));
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, {
      cwd: dir,
      encoding: "utf8",
      timeout: 25000,
      maxBuffer: 6e6,
      stdio: ["ignore", "pipe", "pipe"],
    });
  try {
    fs.writeFileSync(path.join(dir, "doc.pdf"), buf);
    const raw = run("pdftotext", "doc.pdf", "-");
    if (raw.trim() || process.env.OCR_ENABLED === "false") return raw;
    run("pdftoppm", "-scale-to", "2000", "-l", "5", "-png", "doc.pdf", "page");
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".png"))
      .map((f) => run("tesseract", f, "stdout"))
      .join("\n");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
process.on("message", ({ bytes, ext }) => {
  try {
    const body = (
      ext === "pdf"
        ? pdf(bytes)
        : ext === "txt"
          ? new TextDecoder("utf-8", { fatal: true }).decode(bytes)
          : office(bytes, ext)
    )
      .replace(/\s+/g, " ")
      .trim();
    if (!body || body.includes("\0")) throw Error("No readable text");
    if (body.length > 2000000) throw Error("Extracted text too large");
    const words = tokens(body);
    if (!words.length || words.length > 200000)
      throw Error("Expected 1–200,000 words");
    process.send({ body, words });
  } catch (e) {
    process.send({
      error:
        e.code === "ENOENT"
          ? "Install Poppler and Tesseract"
          : e.message.slice(0, 220),
    });
  }
});
