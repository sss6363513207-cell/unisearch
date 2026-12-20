import "dotenv/config";
import mysql from "mysql2/promise";
export const config = {
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD_B64
    ? Buffer.from(process.env.DB_PASSWORD_B64, "base64").toString()
    : process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "university_search",
  charset: "utf8mb4",
  allowPublicKeyRetrieval: ["127.0.0.1", "localhost", "::1"].includes(
    process.env.DB_HOST || "127.0.0.1",
  ),
};
if (!/^[a-zA-Z0-9_]+$/.test(config.database)) throw Error("Invalid DB_NAME");
export const pool = mysql.createPool({ ...config, connectionLimit: 12 });
export async function sql(s, p = [], c = pool) {
  return (await c.query(s, p))[0];
}
export async function transaction(fn) {
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const v = await fn((s, p) => sql(s, p, c));
    await c.commit();
    return v;
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}
export async function clearIndex(q, id) {
  await q(
    "UPDATE terms t JOIN postings p ON t.term=p.term SET t.df=t.df-1 WHERE p.doc=?",
    [id],
  );
  await q("DELETE FROM postings WHERE doc=?", [id]);
  await q("DELETE FROM terms WHERE df=0");
}
export async function publish(q, id, { body, words }) {
  await clearIndex(q, id);
  const map = new Map();
  words.forEach((w, i) => {
    if (!map.has(w)) map.set(w, []);
    map.get(w).push(i);
  });
  const entries = [...map].sort(([a], [b]) => (a < b ? -1 : 1));
  for (let i = 0; i < entries.length; i += 500) {
    const part = entries.slice(i, i + 500);
    await q(
      "INSERT INTO terms(term,df) VALUES ? ON DUPLICATE KEY UPDATE df=df+1",
      [part.map(([w]) => [w, 1])],
    );
    await q("INSERT INTO postings(term,doc,positions,tf) VALUES ?", [
      part.map(([w, p]) => [w, id, JSON.stringify(p), p.length]),
    ]);
  }
  await q("UPDATE documents SET status='INDEXED',body=?,tokens=? WHERE id=?", [
    body,
    words.length,
    id,
  ]);
}
// Serialize mutations to shared document frequencies, keeping extraction parallel.
export function indexWrite(fn) {
  return transaction(async (q) => {
    await q("SELECT id FROM index_lock WHERE id=1 FOR UPDATE");
    return fn(q);
  });
}
