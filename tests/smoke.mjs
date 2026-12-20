import assert from "node:assert/strict";
import fs from "node:fs";
import "dotenv/config";
const stamp = Date.now(),
  password = "Sample" + stamp;
function client() {
  let cookie = "";
  return async (path, body, method = body ? "POST" : "GET", status = 200) => {
    const form = body instanceof FormData;
    const res = await fetch(
      "http://127.0.0.1:" + (process.env.PORT || 5173) + "/api/" + path,
      {
        method,
        headers: {
          cookie,
          "X-Uni": "1",
          ...(form ? {} : { "Content-Type": "application/json" }),
        },
        body: form ? body : body ? JSON.stringify(body) : undefined,
      },
    );
    if (res.headers.has("set-cookie"))
      cookie = res.headers.get("set-cookie").split(";")[0];
    const data = res.headers.get("content-type")?.includes("application/json")
      ? await res.json()
      : await res.text();
    assert.equal(
      res.status,
      status,
      path + " " + JSON.stringify(data).slice(0, 150),
    );
    return data;
  };
}
const a = client(),
  f = client(),
  s = client();
await a("login", {
  email: process.env.ADMIN_EMAIL,
  password: process.env.ADMIN_PASSWORD,
});
const [x, y, z] = await a("departments");
const faculty = {
  name: "Faculty",
  role: "FACULTY",
  email: "f" + stamp + "@test.org",
  password,
  depts: [x.id, y.id],
};
const student = {
  ...faculty,
  name: "Student",
  email: "s" + stamp + "@test.org",
  depts: [z.id],
};
await a("admin/users", faculty);
await s("register", student);
await s("login", student, "POST", 403);
const user = (await a("admin/users")).find((u) => u.email === student.email);
assert.equal(user.role, "STUDENT");
await a("admin/users/" + user.id, { depts: [z.id], active: true }, "PUT");
await s("login", student);
await f("login", faculty);
await s("admin/users", null, "GET", 403);
assert.equal((await a("admin/workers")).length, 3);
const form = new FormData();
form.set("scope", "DEPARTMENT");
form.set("dept", x.id);
form.append(
  "files",
  new Blob(["machine learning machine learning " + stamp]),
  "notes.txt",
);
for (const file of process.argv.slice(2))
  form.append(
    "files",
    new Blob([fs.readFileSync(file)]),
    file.split("/").pop(),
  );
const { ids } = await f("documents", form);
await f("documents", form, "POST", 409);
async function ready() {
  for (let i = 0; i < 70; i++) {
    let docs = (await f("documents")).filter((d) => ids.includes(d.id));
    if (docs.some((d) => d.error)) throw Error(JSON.stringify(docs));
    if (docs.every((d) => d.status === "INDEXED") && docs.length === ids.length)
      return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw Error("Timeout");
}
await ready();
const search =
  "search?q=" + encodeURIComponent('"machine learning" AND NOT obsolete');
assert.equal(
  (await f(search)).items.filter((i) => ids.includes(i.id)).length,
  ids.length,
);
assert.equal(
  (await s(search)).items.filter((i) => ids.includes(i.id)).length,
  0,
);
await s("file/" + ids[0], null, "GET", 404);
await s("documents/" + ids[0], null, "DELETE", 403);
assert.match(await f("file/" + ids[0]), /machine/);
const repl = new FormData();
repl.set("file", new Blob(["replacement " + stamp]), "new.txt");
await f("documents/" + ids[0] + "/replace", repl);
await ready();
assert.equal(
  (await f(search)).items.some((i) => i.id === ids[0]),
  false,
);
await f("documents/" + ids[0], { title: "Shared", scope: "UNIVERSITY" }, "PUT");
assert.match(await s("file/" + ids[0]), /replacement/);
for (const id of ids) await f("documents/" + id, null, "DELETE");
console.log(
  "Passed role, approval, access, search, duplicate, replacement and deletion tests for",
  ids.length,
  "files",
);
const broken = new FormData();
broken.set("files", new Blob(["   "]), "empty.txt");
const [bad] = (await f("documents", broken)).ids;
for (let n = 1; n <= 2; n++) {
  let job;
  for (let i = 0; i < 30; i++) {
    job = (await a("documents")).find((d) => d.id === bad);
    if (job.status === "FAILED") break;
    await new Promise((r) => setTimeout(r, 300));
  }
  assert.equal(job.status, "FAILED");
  assert.equal(job.attempts, n);
  if (n === 1) await a("documents/" + bad + "/retry", {});
}
await a("documents/" + bad, null, "DELETE");
console.log("Failed document reporting and administrator retry passed");
