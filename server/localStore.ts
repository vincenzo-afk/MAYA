import type { PGlite } from "@electric-sql/pglite";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import fs from "node:fs/promises";
import path from "node:path";

/** Local mode keeps every record and recording on this computer. It is opt-in because it skips email verification. */
export function isLocalStorageMode(env: NodeJS.ProcessEnv = process.env) {
  return env.MAYA_STORAGE?.trim().toLowerCase() === "local";
}

function dataDir() {
  return path.resolve(process.env.MAYA_DATA_DIR?.trim() || ".maya-data");
}

export function localMediaRoot() {
  return path.join(dataDir(), "media");
}

export async function writeLocalMedia(key: string, bytes: Uint8Array) {
  const root = localMediaRoot();
  const target = path.resolve(root, key);
  if (!target.startsWith(root + path.sep)) throw new Error("Invalid media key.");
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, bytes);
}

async function openDatabase(directory: string) {
  // Loaded on demand so hosted deployments never pay for the embedded database.
  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite"),
    import("drizzle-orm/pglite/migrator"),
  ]);
  if (!directory.startsWith("memory://")) await fs.mkdir(directory, { recursive: true });
  const database = new PGlite(directory);
  // The tracked migrations grant and revoke access for roles that Supabase normally provides.
  for (const role of ["anon", "authenticated", "service_role"]) {
    await database.exec(`DO $$ BEGIN CREATE ROLE ${role}; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
  }
  await migrate(drizzle(database), { migrationsFolder: path.resolve("drizzle") });
  return database;
}

const quote = (name: string) => {
  if (!/^[a-z_]+$/.test(name)) throw new Error(`Unsupported column or table: ${name}`);
  return `"${name}"`;
};
const json = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Runs the small set of Supabase REST requests that db.ts makes as SQL, and refuses anything else. */
async function runRestRequest(database: PGlite, url: URL, init: RequestInit) {
  const headers = new Headers(init.headers);
  const method = init.method ?? "GET";
  const table = quote(url.pathname.split("/").pop() ?? "");
  const params: unknown[] = [];
  const bind = (value: unknown) => {
    params.push(value !== null && typeof value === "object" ? JSON.stringify(value) : value);
    return `$${params.length}`;
  };
  const body = method === "GET" ? {} : JSON.parse(String(init.body)) as Record<string, unknown>;
  const columns = Object.keys(body);
  const values = columns.map((column) => bind(body[column]));

  const filters: string[] = [];
  let suffix = "";
  let conflict = "";
  url.searchParams.forEach((value, name) => {
    if (name === "select" || name === "columns") return;
    if (name === "on_conflict") conflict = value;
    else if (name === "order") {
      const [column, direction] = value.split(".");
      // The id breaks ties so messages saved in the same instant keep their order.
      const order = direction === "desc" ? "DESC" : "ASC";
      suffix = ` ORDER BY ${quote(column)} ${order}, "id" ${order}${suffix}`;
    } else if (name === "limit") suffix += ` LIMIT ${Number.parseInt(value, 10)}`;
    else if (value.startsWith("eq.")) filters.push(`${quote(name)}::text = ${bind(value.slice(3))}`);
    else throw new Error(`Unsupported filter: ${name}=${value}`);
  });
  const where = filters.length ? ` WHERE ${filters.join(" AND ")}` : "";

  let sql: string;
  if (method === "GET") sql = `SELECT * FROM ${table}${where}${suffix}`;
  else if (method === "POST") {
    const updates = columns.map((column) => `${quote(column)} = EXCLUDED.${quote(column)}`).join(", ");
    const action = headers.get("prefer")?.includes("ignore-duplicates") ? "NOTHING" : `UPDATE SET ${updates}`;
    sql = `INSERT INTO ${table} (${columns.map(quote).join(", ")}) VALUES (${values.join(", ")})${conflict ? ` ON CONFLICT (${conflict.split(",").map(quote).join(", ")}) DO ${action}` : ""} RETURNING *`;
  } else if (method === "PATCH" && filters.length) {
    sql = `UPDATE ${table} SET ${columns.map((column, index) => `${quote(column)} = ${values[index]}`).join(", ")}${where} RETURNING *`;
  } else throw new Error(`Unsupported database request: ${method}`);

  const { rows } = await database.query(sql, params);
  if (headers.get("accept")?.includes("vnd.pgrst.object")) {
    return rows.length === 1 ? json(rows[0]) : json({ code: "PGRST116", message: "Expected exactly one row." }, 406);
  }
  return json(rows);
}

/** A Supabase client whose requests never leave this process, so db.ts works unchanged. */
export function createLocalClient(directory = path.join(dataDir(), "db")): SupabaseClient {
  let database: Promise<PGlite> | undefined;
  return createClient("http://maya.local", "local", {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: {
      fetch: async (input, init = {}) => {
        try {
          const url = new URL(String(input));
          if (!url.pathname.startsWith("/rest/v1/")) throw new Error("Only database requests are available in local mode.");
          return await runRestRequest(await (database ??= openDatabase(directory)), url, init);
        } catch (error) {
          return json({ message: error instanceof Error ? error.message : "Local database error." }, 400);
        }
      },
    },
  });
}
