// A stand-in for the Supabase sync backend, for tests: the real migration
// (supabase/migrations) running in PGlite (Postgres compiled to WebAssembly), called the way
// PostgREST calls it: named arguments, as the `anon` role, errors as { code, message }.
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = join(import.meta.dirname, "..", "supabase", "migrations");

export async function startBackend() {
  const db = new PGlite({ extensions: { pgcrypto } });
  // What a Supabase database has before any migration.
  await db.exec(`create schema extensions; create role anon nologin; create role authenticated nologin;
    grant usage on schema public, extensions to anon, authenticated;`);
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(join(dir, f), "utf8"));

  /** POST /rest/v1/rpc/<name>: resolves to { status, body }. */
  async function rpc(name, args = {}) {
    if (!/^[a-z_]+$/.test(name)) return { status: 404, body: { message: "not found" } };
    const keys = Object.keys(args);
    if (!keys.every((k) => /^p_[a-z_]+$/.test(k))) return { status: 400, body: { message: "bad argument" } };
    const params = keys.map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k]));
    const call = `select to_jsonb(public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")})) as r`;
    try {
      const res = await db.transaction(async (tx) => {
        await tx.exec("set local role anon");
        return tx.query(call, params);
      });
      return { status: 200, body: res.rows[0]?.r ?? null };
    } catch (e) {
      return { status: 400, body: { code: e.code, message: e.message } };
    }
  }

  /** Run SQL as the `anon` role, as anyone holding the public key could through the REST API. */
  async function asAnon(sql) {
    return db.transaction(async (tx) => {
      await tx.exec("set local role anon");
      return tx.query(sql);
    });
  }
  return { db, rpc, asAnon };
}
