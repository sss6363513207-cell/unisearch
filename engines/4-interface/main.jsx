import React, { useState as state, useEffect as effect } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
const obj = (f) => Object.fromEntries(new FormData(f));
async function api(path, body, method = body ? "POST" : "GET") {
  const form = body instanceof FormData;
  const res = await fetch("/api/" + path, {
    method,
    headers: {
      "X-Uni": "1",
      ...(form ? {} : { "Content-Type": "application/json" }),
    },
    body: form ? body : JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401 && !["login", "me"].includes(path))
      location.reload();
    throw Error(data.error);
  }
  return data;
}
function Brand() {
  return (
    <strong className="brand">
      <svg
        viewBox="0 0 38 38"
        width="34"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.5"
      >
        <path d="M4 6v21l12 5V11zM21 11v21l13-5V6z" />
      </svg>
      UniSearch
    </strong>
  );
}
function Shelf() {
  return (
    <svg viewBox="0 0 400 165" aria-hidden="true" className="shelf">
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
        <g
          key={i}
          transform={
            "translate(" +
            (i * 36 + 4) +
            " 160) rotate(" +
            (i === 9 ? 14 : 0) +
            ")"
          }
        >
          <rect
            y={-90 - ((i * 17) % 63)}
            width="31"
            height={90 + ((i * 17) % 63)}
            rx="3"
            fill={["#86b6ff", "#f9bf8b", "#e1eeff", "#a1d5c6"][i % 4]}
          />
          <path
            d={"M5 -15h21 M5 -21h21 M15 -38v-40"}
            stroke="#1d3871"
            strokeWidth="2"
          />
        </g>
      ))}
    </svg>
  );
}
function App() {
  const [me, setMe] = state(null),
    [reg, setReg] = state(location.hash === "#register"),
    [page, setPage] = state("Search"),
    [depts, setDepts] = state([]),
    [docs, setDocs] = state([]),
    [users, setUsers] = state([]),
    [workers, setWorkers] = state([]),
    [message, msg] = state(""),
    [edit, setEdit] = state(null),
    [filter, setFilter] = state(""),
    [dept, setDept] = state(""),
    [results, setResults] = state(null),
    [query, setQuery] = state(""),
    [busy, setBusy] = state(false);
  const admin = me?.role === "ADMIN";
  const name = (id) => depts.find((d) => d.id === id)?.name;
  const options = (all = false) =>
    depts
      .filter((d) => all || admin || !me || me.depts.includes(d.id))
      .map((d) => (
        <option key={d.id} value={d.id}>
          {d.name}
        </option>
      ));
  async function run(fn) {
    msg("");
    try {
      await fn();
    } catch (e) {
      msg(e.message);
    }
  }
  async function refresh() {
    const [d, ds] = await Promise.all([api("documents"), api("departments")]);
    setDocs(d);
    setDepts(ds);
    if (admin) {
      setUsers(await api("admin/users"));
      setWorkers(await api("admin/workers"));
    }
  }
  effect(() => {
    run(async () => {
      setDepts(await api("departments"));
      setMe(await api("me").catch(() => null));
    });
  }, []);
  effect(() => {
    if (!me) return;
    run(refresh);
    const stream = new EventSource("/api/events");
    let timer;
    stream.onmessage = () => {
      clearTimeout(timer);
      timer = setTimeout(() => refresh().catch((e) => msg(e.message)), 200);
    };
    const poll = setInterval(
      () => refresh().catch((e) => msg(e.message)),
      20000,
    );
    return () => {
      stream.close();
      clearTimeout(timer);
      clearInterval(poll);
    };
  }, [me]);
  const go = (p) => {
    setPage(p);
    setEdit(null);
    setFilter("");
    setDept("");
    msg("");
  };
  const note = message && (
    <div className="notice" role="status">
      {message}
      <button className="link" onClick={() => msg("")}>
        ×
      </button>
    </div>
  );
  function submit(fn) {
    return (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      run(async () => {
        setBusy(true);
        try {
          await fn(form, obj(form));
        } finally {
          setBusy(false);
        }
      });
    };
  }
  if (!me)
    return (
      <main className="login">
        <aside>
          <Brand />
          <div>
            <small>UNIVERSITY DOCUMENT LIBRARY</small>
            <h1>
              Find your next
              <br />
              reference.
            </h1>
            <p>
              Search lecture notes, presentations and papers across your
              departments.
            </p>
          </div>
          <Shelf />
        </aside>
        <section>
          <form
            key={String(reg)}
            onSubmit={submit(async (f, data) => {
              if (reg) {
                await api("register", { ...data, depts: [data.dept] });
                setReg(false);
                location.hash = "";
                msg(
                  "Request sent. An administrator must approve your account before you sign in.",
                );
              } else {
                await api("login", data);
                setMe(await api("me"));
              }
            })}
          >
            <small>CAMPUS ACCESS</small>
            <h2>{reg ? "Student registration" : "Welcome back"}</h2>
            {note}
            {reg && (
              <>
                <label>
                  Full name
                  <input required name="name" />
                </label>
                <label>
                  Department
                  <select name="dept" required>
                    <option value="">Select department</option>
                    {options()}
                  </select>
                </label>
              </>
            )}
            <label>
              Email
              <input name="email" type="email" required />
            </label>
            <label>
              Password
              <input
                type="password"
                name="password"
                minLength={10}
                maxLength={128}
                required
                placeholder="At least 10 characters"
              />
            </label>
            <button disabled={busy}>
              {reg ? "Request access" : "Sign in"}
            </button>
            <button
              type="button"
              className="link"
              onClick={() => {
                location.hash = reg ? "" : "register";
                setReg(!reg);
                msg("");
              }}
            >
              {reg ? "Back to sign in" : "Register as a student"}
            </button>
          </form>
        </section>
      </main>
    );
  const nav = [
    "Search",
    "Library",
    "Upload",
    ...(admin ? ["People", "Departments", "Monitor"] : []),
  ];
  const lookup = async (q, offset = 0) => {
    const data = await api(
      "search?q=" + encodeURIComponent(q) + "&offset=" + offset,
    );
    setResults({ ...data, q, offset });
  };
  const action = async (path, body, method) => {
    await api(path, body, method);
    await refresh();
    setResults(null);
    msg("Changes saved.");
  };
  function card(d, controls = false) {
    const own = admin || me.id === d.owner,
      url = "documents/" + d.id;
    return (
      <article key={d.id}>
        <div className="row">
          <small>
            {d.filename.split(".").pop().toUpperCase()} ·{" "}
            {d.category || "Document"}
          </small>
          <span className={"status " + d.status}>
            {d.score != null ? "Score " + d.score : d.status}
          </span>
        </div>
        <h3>{d.title}</h3>
        <p>
          {[
            d.author,
            name(d.dept),
            d.subject,
            d.semester && "Sem " + d.semester,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {d.snippet && <p className="snippet">{d.snippet}</p>}
        <div className="sub">
          {d.scope} · {d.tokens} words ·{" "}
          {new Date(d.created).toLocaleDateString()}
        </div>
        {d.error && <p role="alert">{d.error}</p>}
        <div className="actions">
          {/\.pdf$/i.test(d.filename) && (
            <a
              href={"/api/file/" + d.id + "?preview=1"}
              target="_blank"
              rel="noreferrer"
            >
              Preview
            </a>
          )}
          <a href={"/api/file/" + d.id}>Download</a>
          {controls && own && (
            <>
              <button
                className="link"
                onClick={() => {
                  go("Upload");
                  setEdit(d);
                }}
              >
                Edit
              </button>
              <label className="replace">
                Replace
                <input
                  type="file"
                  accept=".txt,.docx,.pdf,.pptx"
                  onChange={(e) => {
                    const f = e.target.files[0];
                    e.target.value = "";
                    if (
                      f &&
                      confirm("Replace this file and rebuild its index?")
                    ) {
                      const b = new FormData();
                      b.set("file", f);
                      run(() => action(url + "/replace", b));
                    }
                  }}
                />
              </label>
              <button
                className="link"
                onClick={() => run(() => action(url + "/retry", {}))}
              >
                {d.status === "FAILED" ? "Retry" : "Reindex"}
              </button>
              <button
                className="link danger"
                onClick={() =>
                  confirm("Delete " + d.title + " permanently?") &&
                  run(() => action(url, undefined, "DELETE"))
                }
              >
                Delete
              </button>
            </>
          )}
        </div>
      </article>
    );
  }
  function person(u) {
    const id = u?.id,
      role = u?.role;
    return (
      <form
        className="panel"
        key={id ? JSON.stringify(u) : "new"}
        onSubmit={submit(async (f, b) => {
          await action(
            "admin/users" + (id ? "/" + id : ""),
            {
              ...b,
              depts: new FormData(f).getAll("depts"),
              active: !!b.active,
            },
            id ? "PUT" : "POST",
          );
          if (!id) f.reset();
        })}
      >
        {id ? (
          <>
            <h3>{u.name}</h3>
            <p>
              {u.email} · {role}
            </p>
          </>
        ) : (
          <>
            <h3>Create account</h3>
            <div className="grid">
              <label>
                Name
                <input name="name" required />
              </label>
              <label>
                Email
                <input type="email" name="email" required />
              </label>
              <label>
                Role
                <select name="role">
                  <option>FACULTY</option>
                  <option>STUDENT</option>
                </select>
              </label>
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  minLength="10"
                  required
                />
              </label>
            </div>
          </>
        )}
        <p>Choose one department for students or one or more for faculty.</p>
        <div className="actions">
          {depts.map((d) => (
            <label key={d.id}>
              <input
                name="depts"
                type={role === "STUDENT" ? "radio" : "checkbox"}
                value={d.id}
                defaultChecked={u?.departments
                  ?.split(",")
                  .includes(String(d.id))}
              />
              {d.name}
            </label>
          ))}
        </div>
        <div className="actions">
          {id && (
            <label>
              <input
                type="checkbox"
                name="active"
                defaultChecked={!!u.active}
              />
              Active
            </label>
          )}
          <button disabled={busy}>
            {id ? "Save access" : "Create account"}
          </button>
        </div>
      </form>
    );
  }
  const list = docs.filter(
    (d) =>
      (!dept || String(d.dept) === dept) &&
      [d.title, d.author, d.subject, d.category, d.filename]
        .join(" ")
        .toLowerCase()
        .includes(filter.toLowerCase()),
  );
  return (
    <>
      <header>
        <Brand />
        <nav>
          {nav.map((p) => (
            <button
              key={p}
              className={p === page ? "selected" : ""}
              onClick={() => go(p)}
            >
              {p}
            </button>
          ))}
        </nav>
        <button
          className="link"
          onClick={() =>
            run(async () => {
              await api("logout", {});
              location.href = "/";
            })
          }
        >
          Sign out
        </button>
      </header>
      <main className="workspace">
        <div className="row">
          <small>
            {me.role} / {me.name}
          </small>
          <span className="sub">
            {admin ? "All departments" : me.depts.map(name).join(" · ")}
          </span>
        </div>
        {note}
        {page === "Search" ? (
          <>
            <section className="hero">
              <Shelf />
              <h1>Search the library</h1>
              <form className="bar" onSubmit={submit(() => lookup(query))}>
                <input
                  required
                  aria-label="Search documents"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search inside documents…"
                />
                <button disabled={busy}>Search</button>
              </form>
              <p>
                Use uppercase AND, OR, NOT and parentheses. Put exact phrases in
                quotes.
              </p>
              <div className="actions">
                {[
                  '"machine learning"',
                  "database AND indexing",
                  "networks OR security",
                ].map((q) => (
                  <button key={q} onClick={() => setQuery(q)}>
                    {q}
                  </button>
                ))}
              </div>
            </section>
            <div className="row">
              <h2>
                {results
                  ? results.total +
                    (results.total === 1 ? " result for " : " results for ") +
                    results.q
                  : "Recently indexed"}
              </h2>
              {results && (
                <button className="link" onClick={() => setResults(null)}>
                  Clear results
                </button>
              )}
            </div>
            {(results
              ? results.items
              : docs.filter((d) => d.status === "INDEXED").slice(0, 5)
            ).map((d) => card(d))}
            {results?.total === 0 && (
              <p>No accessible documents match. Try fewer words.</p>
            )}
            {!results && !docs.some((d) => d.status === "INDEXED") && (
              <p>Upload a document to start searching its contents.</p>
            )}
            {results && (
              <div className="actions">
                {[-10, 10].map((delta) => (
                  <button
                    key={delta}
                    disabled={
                      results.offset + delta < 0 ||
                      results.offset + delta >= results.total
                    }
                    onClick={() =>
                      run(() => lookup(results.q, results.offset + delta))
                    }
                  >
                    {delta < 0 ? "Previous" : "Next"}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <h1>{edit ? "Edit document" : page}</h1>
        )}
        {page === "Library" && (
          <>
            <div className="grid">
              <input
                placeholder="Filter by title, subject, category or author"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              <select value={dept} onChange={(e) => setDept(e.target.value)}>
                <option value="">All departments</option>
                {options(true)}
              </select>
            </div>
            <p>
              {list.length} {list.length === 1 ? "document" : "documents"}
            </p>
            {list.map((d) => card(d, true))}
          </>
        )}
        {page === "Upload" && (
          <form
            className="panel"
            key={edit?.id || 0}
            onSubmit={submit(async (f, b) => {
              if (edit) await api("documents/" + edit.id, b, "PUT");
              else await api("documents", new FormData(f));
              go("Library");
              setResults(null);
              msg(edit ? "Saved." : "Files queued for indexing.");
              await refresh();
            })}
          >
            {!edit && (
              <label className="drop">
                Choose up to 10 files · PDF, DOCX, PPTX or TXT · 10 MB each
                <input
                  name="files"
                  type="file"
                  multiple
                  required
                  accept=".pdf,.txt,.docx,.pptx"
                />
              </label>
            )}
            <div className="grid">
              {["title", "subject", "semester", "category"].map((k) => (
                <label key={k}>
                  {k[0].toUpperCase() + k.slice(1)}
                  <input
                    name={k}
                    required={!!edit && k === "title"}
                    defaultValue={edit?.[k]}
                    placeholder={
                      k === "title" ? "Batch uploads use filenames" : ""
                    }
                  />
                </label>
              ))}
              <label>
                Visibility
                <select name="scope" defaultValue={edit?.scope || "UNIVERSITY"}>
                  <option value="UNIVERSITY">
                    University · all active users
                  </option>
                  <option value="DEPARTMENT">Department only</option>
                  <option value="PRIVATE">Owner and admins</option>
                </select>
              </label>
              <label>
                Department
                <select name="dept" defaultValue={edit?.dept || ""}>
                  <option value="">No department</option>
                  {options()}
                </select>
              </label>
            </div>
            <div className="actions">
              <button disabled={busy}>
                {edit ? "Save changes" : "Upload and index"}
              </button>
              <button
                type="button"
                className="link"
                onClick={() => go("Library")}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
        {page === "People" && (
          <>
            {person(null)}
            <h2>Manage access</h2>
            {users.filter((u) => u.role !== "ADMIN").map(person)}
          </>
        )}
        {page === "Departments" &&
          [null, ...depts].map((d) => (
            <form
              className="bar panel"
              key={d?.id || 0}
              onSubmit={submit(async (f, b) => {
                await action(
                  "admin/departments" + (d ? "/" + d.id : ""),
                  b,
                  d ? "PUT" : "POST",
                );
                if (!d) f.reset();
              })}
            >
              <input
                name="name"
                required
                defaultValue={d?.name}
                placeholder="New department"
              />
              <button>{d ? "Rename" : "Add"}</button>
              {d && (
                <button
                  type="button"
                  className="link danger"
                  onClick={() =>
                    confirm("Remove department?") &&
                    run(() =>
                      action("admin/departments/" + d.id, undefined, "DELETE"),
                    )
                  }
                >
                  Remove
                </button>
              )}
            </form>
          ))}
        {page === "Monitor" && (
          <>
            <div className="grid">
              {workers.map((w, i) => (
                <section className="panel" key={i}>
                  <small>
                    WORKER {i + 1} · PID {w.pid}
                  </small>
                  <h3>{w.doc ? "Processing #" + w.doc : "Idle"}</h3>
                </section>
              ))}
            </div>
            <h2>Queue and failures</h2>
            {docs.every((d) => d.status === "INDEXED") && (
              <p>All jobs complete.</p>
            )}
            {docs
              .filter((d) => d.status !== "INDEXED")
              .map((d) => (
                <div key={d.id}>
                  #{d.id} · Attempts {d.attempts}
                  {card(d, true)}
                </div>
              ))}
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
