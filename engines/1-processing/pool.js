import { fork } from "node:child_process";
import { sql, transaction, indexWrite, publish } from "../3-index/db.js";
export const workers = [];
export async function startWorkers(notify) {
  await sql("UPDATE documents SET status='QUEUED' WHERE status='PROCESSING'");
  function spawn(slot) {
    const child = fork(new URL("./worker.js", import.meta.url), [], {
      serialization: "advanced",
      env: {
        PATH: process.env.PATH,
        OCR_ENABLED: process.env.OCR_ENABLED,
        OMP_THREAD_LIMIT: "1",
      },
    });
    const w = (workers[slot] = { pid: child.pid, doc: null, child });
    child.on("error", () => child.kill());
    child.on("message", (result) => finish(w, result));
    child.on("exit", () => {
      w.dead = true;
      finish(w, { error: "Worker interrupted or timed out" });
      setTimeout(() => spawn(slot), 500);
    });
  }
  async function finish(w, result) {
    if (!w.doc || w.saving) return;
    w.saving = true;
    clearTimeout(w.timer);
    const guard =
      "SELECT j.doc FROM jobs j JOIN documents d ON d.id=j.doc WHERE j.doc=? AND j.revision=? AND d.status='PROCESSING' FOR UPDATE";
    const args = [w.doc, w.revision];
    try {
      if (result.error) throw Error(result.error);
      await indexWrite(async (q) => {
        if ((await q(guard, args)).length) await publish(q, w.doc, result);
      });
    } catch (e) {
      await transaction(async (q) => {
        if (!(await q(guard, args)).length) return;
        await q("UPDATE documents SET status='FAILED' WHERE id=?", [w.doc]);
        await q("UPDATE jobs SET error=? WHERE doc=?", [
          result.error || "Index commit failed. Retry job.",
          w.doc,
        ]);
      }).catch((err) => console.error(err.code));
      if (!result.error) console.error(e.code);
    } finally {
      w.doc = null;
      w.saving = false;
      notify();
    }
  }
  for (let i = 0; i < 3; i++) spawn(i);
  let polling = false;
  setInterval(async () => {
    if (polling) return;
    polling = true;
    try {
      for (const w of workers) {
        if (w.doc || w.dead) continue;
        const job = await transaction(async (q) => {
          const [d] = await q(
            "SELECT id,filename FROM documents WHERE status='QUEUED' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED",
          );
          if (!d) return;
          await q("UPDATE documents SET status='PROCESSING' WHERE id=?", [
            d.id,
          ]);
          await q(
            "UPDATE jobs SET attempts=attempts+1,error=NULL WHERE doc=?",
            [d.id],
          );
          const [j] = await q(
            "SELECT revision,bytes FROM jobs JOIN files USING(doc) WHERE doc=?",
            [d.id],
          );
          return { ...d, ...j };
        });
        if (!job) break;
        w.doc = job.id;
        w.revision = job.revision;
        if (w.dead) {
          await finish(w, { error: "Worker unavailable" });
          continue;
        }
        w.timer = setTimeout(() => w.child.kill("SIGKILL"), 90000);
        w.child.send({
          bytes: job.bytes,
          ext: job.filename.split(".").pop().toLowerCase(),
        });
        notify();
      }
    } catch (e) {
      console.error(e.code);
    } finally {
      polling = false;
    }
  }, 600);
}
