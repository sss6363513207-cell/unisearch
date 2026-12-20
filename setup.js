import { config, pool, sql } from "./engines/3-index/db.js";
import { hash, emailOf } from "./auth.js";
import mysql from "mysql2/promise";
import fs from "node:fs";
const c = await mysql.createConnection({ ...config, database: undefined });
try {
  const [dbs] = await c.query("SHOW DATABASES LIKE ?", [config.database]);
  if (!dbs.some((d) => Object.values(d).includes(config.database)))
    await c.query("CREATE DATABASE ?? CHARACTER SET utf8mb4", [
      config.database,
    ]);
  for (const stmt of fs
    .readFileSync("engines/3-index/schema.sql", "utf8")
    .split(";"))
    if (stmt.trim()) await sql(stmt);
  if (!(await sql("SELECT id FROM users WHERE role='ADMIN' LIMIT 1")).length) {
    await sql(
      "INSERT INTO users(name,email,password_hash,role,active) VALUES('Administrator',?,?,'ADMIN',1)",
      [
        emailOf(process.env.ADMIN_EMAIL),
        await hash(process.env.ADMIN_PASSWORD),
      ],
    );
  }
  if (!(await sql("SELECT id FROM departments LIMIT 1")).length)
    await sql(
      "INSERT INTO departments(name) VALUES('Computer Science'),('Electronics'),('Mechanical Engineering')",
    );
  console.log("Ready:", config.database);
} finally {
  await c.end();
  await pool.end();
}
