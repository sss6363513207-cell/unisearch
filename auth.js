import { scrypt, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
export function check(ok, message = "Invalid input", status = 400) {
  if (!ok) throw Object.assign(Error(message), { status });
}
export function emailOf(e) {
  e = String(e || "")
    .trim()
    .toLowerCase();
  check(
    e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e),
    "Enter a valid email",
  );
  return e;
}
export async function hash(p, salt = randomBytes(16).toString("hex")) {
  check(
    typeof p === "string" && p.length >= 10 && p.length <= 128,
    "Use 10–128 password characters",
  );
  return salt + ":" + (await promisify(scrypt)(p, salt, 64)).toString("hex");
}
export async function verify(p, h) {
  return timingSafeEqual(
    Buffer.from(h),
    Buffer.from(await hash(p, h.split(":")[0])),
  );
}
