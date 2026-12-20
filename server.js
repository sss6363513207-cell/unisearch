import express from "express";
import multer from "multer";
import jwt from "jsonwebtoken";
import { createHash } from "node:crypto";
import { hash, verify, check, emailOf } from "./auth.js";
import {
  sql,
  transaction,
  indexWrite,
  clearIndex,
} from "./engines/3-index/db.js";
import { startWorkers, workers } from "./engines/1-processing/pool.js";
import { parse, rank } from "./engines/2-search/search.js";
const app = express(),
  api = express.Router(),
  secret = process.env.JWT_SECRET;
check(secret?.length >= 32, "Set JWT_SECRET in .env");
const streams = new Set();
function notify() {
  for (const r of streams) r.write("data: refresh\n\n");
}
setInterval(() => {
  for (const r of streams) r.write(": alive\n\n");
}, 20000);
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy":
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'",
  });
  next();
});
app.use("/api", api);
api.use(express.json(), (r, s, next) => {
  s.set("Cache-Control", "no-store");
  check(r.method === "GET" || r.get("X-Uni") === "1", "Invalid request", 403);
  next();
});
const admin = (u) => u.role === "ADMIN";
const str = (v, n = 100) =>
  String(v ?? "")
    .trim()
    .slice(0, n);
function required(v, n) {
  const x = str(v, n);
  check(x, "Complete all required fields");
  return x;
}
const deptList = () => sql("SELECT * FROM departments ORDER BY name");
api.get("/departments", async (r, s) => s.json(await deptList()));
const attempts = new Map();
setInterval(() => attempts.clear(), 60000);
function limit(r, s, next) {
  const n = 1 + (attempts.get(r.ip) || 0);
  attempts.set(r.ip, n);
  check(n <= 30, "Try again in a minute", 429);
  next();
}
api.post("/login", limit, async (r, s) => {
  const [u] = await sql("SELECT * FROM users WHERE email=?", [
    emailOf(r.body.email),
  ]);
  check(
    u && (await verify(r.body.password, u.password_hash)),
    "Incorrect email or password",
    401,
  );
  check(u.active, "Account pending approval or disabled", 403);
  s.cookie(
    "uni",
    jwt.sign({ id: u.id, v: u.version }, secret, { expiresIn: "8h" }),
    { httpOnly: true, sameSite: "strict", maxAge: 28800000 },
  ).json({});
});
api.post("/logout", (r, s) => s.clearCookie("uni").json({}));
function departments(b) {
  const ids = [...new Set((Array.isArray(b.depts) ? b.depts : []).map(Number))];
  check(
    ids.length &&
      ids.length <= 100 &&
      ids.every(Number.isSafeInteger) &&
      (b.role === "FACULTY" || ids.length === 1),
    "Choose the required department(s)",
  );
  return ids;
}
async function createUser(b, active) {
  const ids = departments(b),
    pw = await hash(b.password);
  await transaction(async (q) => {
    const { insertId } = await q(
      "INSERT INTO users(name,email,password_hash,role,active) VALUES(?,?,?,?,?)",
      [required(b.name), emailOf(b.email), pw, b.role, active],
    );
    await q("INSERT INTO memberships(uid,dept) VALUES ?", [
      ids.map((d) => [insertId, d]),
    ]);
  });
  notify();
}
api.post("/register", limit, async (r, s) => {
  await createUser({ ...r.body, role: "STUDENT" }, false);
  s.json({});
});
api.use(async (r, s, next) => {
  let data;
  try {
    data = jwt.verify(
      r.headers.cookie?.match(/(?:^|; )uni=([^;]+)/)?.[1],
      secret,
    );
  } catch {}
  check(data, "Sign in again", 401);
  const [u] = await sql(
    "SELECT id,name,email,role FROM users WHERE id=? AND version=? AND active=1",
    [data.id, data.v],
  );
  check(u, "Sign in again", 401);
  u.depts = (await sql("SELECT dept FROM memberships WHERE uid=?", [u.id])).map(
    (d) => d.dept,
  );
  r.u = u;
  next();
});
api.get("/me", (r, s) => s.json(r.u));
api.get("/events", (r, s) => {
  s.set("Content-Type", "text/event-stream");
  s.flushHeaders();
  streams.add(s);
  r.on("close", () => streams.delete(s));
});
api.use("/admin", (r, s, next) => {
  check(admin(r.u), "Admin only", 403);
  next();
});
api.get("/admin/users", async (r, s) =>
  s.json(
    await sql(
      "SELECT u.id,name,email,role,active, GROUP_CONCAT(dept) AS departments FROM users u LEFT JOIN memberships ON uid=u.id GROUP BY u.id ORDER BY active,u.id",
    ),
  ),
);
api.post("/admin/users", async (r, s) => {
  check(["FACULTY", "STUDENT"].includes(r.body.role));
  await createUser(r.body, true);
  s.json({});
});
api.put("/admin/users/:id", async (r, s) => {
  const id = Number(r.params.id);
  await transaction(async (q) => {
    const [u] = await q(
      "SELECT role FROM users WHERE id=? AND role<>'ADMIN' FOR UPDATE",
      [id],
    );
    check(u);
    const ids = departments({ ...r.body, role: u.role });
    await q("DELETE FROM memberships WHERE uid=?", [id]);
    await q("INSERT INTO memberships(uid,dept) VALUES ?", [
      ids.map((d) => [id, d]),
    ]);
    await q("UPDATE users SET active=?,version=version+1 WHERE id=?", [
      !!r.body.active,
      id,
    ]);
  });
  notify();
  s.json({});
});
api.post("/admin/departments", async (r, s) => {
  await sql("INSERT INTO departments(name) VALUES(?)", [
    required(r.body.name, 90),
  ]);
  notify();
  s.json({});
});
api.put("/admin/departments/:id", async (r, s) => {
  await sql("UPDATE departments SET name=? WHERE id=?", [
    required(r.body.name, 90),
    Number(r.params.id),
  ]);
  notify();
  s.json({});
});
api.delete("/admin/departments/:id", async (r, s) => {
  await sql("DELETE FROM departments WHERE id=?", [Number(r.params.id)]);
  notify();
  s.json({});
});
api.get("/admin/workers", async (r, s) =>
  s.json(workers.map(({ pid, doc }) => ({ pid, doc }))),
);
const visible =
  "(?=1 OR d.owner=? OR d.scope='UNIVERSITY' OR (d.scope='DEPARTMENT' AND EXISTS(SELECT 1 FROM memberships m WHERE m.uid=? AND m.dept=d.dept)))";
const acl = (u) => [+admin(u), u.id, u.id];
const fields =
  "d.id,d.owner,d.title,d.subject,d.semester,d.category,d.dept,d.scope,d.filename,d.status,d.tokens,d.created,u.name AS author";
api.get("/documents", async (r, s) => {
  s.json(
    await sql(
      "SELECT " +
        fields +
        ",j.attempts,IF(d.owner=? OR ?=1,j.error,NULL) AS error FROM documents d JOIN users u ON d.owner=u.id JOIN jobs j ON d.id=j.doc WHERE " +
        visible +
        " AND (d.status='INDEXED' OR d.owner=? OR ?=1) ORDER BY d.id DESC",
      [r.u.id, +admin(r.u), ...acl(r.u), r.u.id, +admin(r.u)],
    ),
  );
});
api.get("/search", async (r, s) => {
  const { tree, terms } = parse(r.query.q);
  const offset = Math.max(0, Math.floor(Number(r.query.offset) || 0));
  const data = await transaction(async (q) => {
    const where = "d.status='INDEXED' AND " + visible;
    const ids = (
      await q("SELECT d.id FROM documents d WHERE " + where, acl(r.u))
    ).map((x) => x.id);
    const rows = await q(
      "SELECT p.term,p.doc,p.positions FROM postings p JOIN documents d ON d.id=p.doc WHERE p.term IN (?) AND " +
        where,
      [terms, ...acl(r.u)],
    );
    const all = rank(ids, rows, tree),
      page = all.slice(offset, offset + 10);
    if (!page.length) return { total: all.length, items: [] };
    const docs = await q(
      "SELECT " +
        fields +
        ",d.body FROM documents d JOIN users u ON u.id=d.owner WHERE d.id IN (?) AND " +
        where,
      [page.map((x) => x.id), ...acl(r.u)],
    );
    return {
      total: all.length,
      items: page.map((item) => {
        const { body, ...doc } = docs.find((x) => x.id === item.id);
        const at = Math.max(
          0,
          terms.map((t) => body.toLowerCase().indexOf(t)).find((i) => i >= 0) ||
            0,
        );
        return {
          ...doc,
          ...item,
          snippet:
            (at > 65 ? "…" : "") +
            body.slice(Math.max(0, at - 65), at + 150) +
            (body.length > at + 150 ? "…" : ""),
        };
      }),
    };
  });
  s.json(data);
});
api.get("/file/:id", async (r, s) => {
  const [file] = await sql(
    "SELECT f.bytes,d.filename FROM documents d JOIN files f ON d.id=f.doc WHERE d.id=? AND " +
      visible +
      " AND (d.status='INDEXED' OR d.owner=? OR ?=1)",
    [Number(r.params.id), ...acl(r.u), r.u.id, +admin(r.u)],
  );
  check(file, "No access", 404);
  s.attachment(file.filename);
  if (r.query.preview && /\.pdf$/i.test(file.filename))
    s.type("application/pdf").set("Content-Disposition", "inline");
  else s.type("application/octet-stream");
  s.send(file.bytes);
});
const upload = multer({
  limits: { files: 10, fileSize: 10485760, fields: 10, fieldSize: 2000 },
});
function fileData(f) {
  check(f?.size, "Choose a nonempty file");
  const ext = f.originalname.split(".").pop().toLowerCase();
  check(
    ["pdf", "txt", "docx", "pptx"].includes(ext) &&
      f.originalname.length <= 240,
    "Use PDF, TXT, DOCX or PPTX",
  );
  const sig = f.buffer.subarray(0, 5).toString();
  check(
    ext === "pdf"
      ? sig === "%PDF-"
      : ext === "txt"
        ? !f.buffer.includes(0)
        : sig.startsWith("PK"),
    "File contents do not match extension",
  );
  return {
    filename: f.originalname,
    digest: createHash("sha256").update(f.buffer).digest("hex"),
  };
}
function meta(b, u) {
  const scope = b.scope || "UNIVERSITY",
    dept = Number(b.dept) || null;
  check(["UNIVERSITY", "PRIVATE", "DEPARTMENT"].includes(scope));
  check(scope !== "DEPARTMENT" || dept, "Choose a department");
  check(
    !dept || admin(u) || u.depts.includes(dept),
    "Department unavailable",
    403,
  );
  return {
    subject: str(b.subject),
    semester: str(b.semester, 20),
    category: str(b.category, 80),
    scope,
    dept,
  };
}
api.post("/documents", upload.array("files", 10), async (r, s) => {
  check(r.files?.length, "Choose files");
  const ids = await transaction(async (q) => {
    const ids = [];
    for (const f of r.files) {
      const info = fileData(f);
      const { insertId } = await q("INSERT INTO documents SET ?", [
        {
          ...info,
          ...meta(r.body, r.u),
          title:
            str(
              r.files.length === 1 && r.body.title
                ? r.body.title
                : info.filename,
              200,
            ) || info.filename.slice(0, 200),
          owner: r.u.id,
          status: "QUEUED",
        },
      ]);
      await q("INSERT INTO files(doc,bytes) VALUES(?,?)", [insertId, f.buffer]);
      await q("INSERT INTO jobs(doc) VALUES(?)", [insertId]);
      ids.push(insertId);
    }
    return ids;
  });
  notify();
  s.json({ ids });
});
function change(action) {
  return async (r, s) => {
    const id = Number(r.params.id);
    await indexWrite(async (q) => {
      const [d] = await q(
        "SELECT owner,status FROM documents WHERE id=? FOR UPDATE",
        [id],
      );
      check(d && (admin(r.u) || d.owner === r.u.id), "No access", 403);
      if (action === "edit") {
        await q("UPDATE documents SET ? WHERE id=?", [
          { ...meta(r.body, r.u), title: required(r.body.title, 200) },
          id,
        ]);
        return;
      }
      await clearIndex(q, id);
      if (action === "delete") {
        await q("DELETE FROM documents WHERE id=?", [id]);
        return;
      }
      if (action === "replace") {
        await q("UPDATE documents SET ? WHERE id=?", [fileData(r.file), id]);
        await q("UPDATE files SET bytes=? WHERE doc=?", [r.file.buffer, id]);
      }
      await q(
        "UPDATE documents SET status='QUEUED',body=NULL,tokens=0 WHERE id=?",
        [id],
      );
      await q("UPDATE jobs SET revision=revision+1,error=NULL WHERE doc=?", [
        id,
      ]);
    });
    notify();
    s.json({});
  };
}
api.put("/documents/:id", change("edit"));
api.delete("/documents/:id", change("delete"));
api.post("/documents/:id/replace", upload.single("file"), change("replace"));
api.post("/documents/:id/retry", change("retry"));
api.use((r, s) => s.sendStatus(404));
app.use(express.static("dist"));
app.use((e, r, s, next) => {
  const msg = {
    ER_DUP_ENTRY: "Duplicate email, department or file. No changes saved.",
    ER_ROW_IS_REFERENCED_2: "Department still in use",
    ER_NO_REFERENCED_ROW_2: "Unknown department",
    LIMIT_FILE_SIZE: "Maximum size is 10 MB per file",
    LIMIT_FILE_COUNT: "Maximum 10 files",
  }[e.code];
  if (!msg && !e.status) console.error(e.code || e.message);
  s.status(msg ? 409 : e.status || 500).json({
    error: msg || (e.status ? e.message : "Request failed. Check server logs."),
  });
});
await startWorkers(notify);
const port = Number(process.env.PORT || 5173);
app.listen(port, "127.0.0.1", () =>
  console.log("UniSearch http://127.0.0.1:" + port),
);
