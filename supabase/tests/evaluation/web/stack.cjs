// Starts a temporary Supabase-like stack: PostgreSQL + the real Supabase Auth + PostgREST + a small gateway.
const { spawn, execFileSync, spawnSync } = require("node:child_process");
const http = require("node:http"), crypto = require("node:crypto"), fs = require("node:fs"), path = require("node:path");
const ROOT = path.resolve(__dirname, "../../../.."), DIR = "/tmp/pdpa-web/run", PG = "/usr/lib/postgresql/16/bin", PORT = 54332;
const nix = (n) => "/nix/store/" + fs.readdirSync("/nix/store").find((d) => d.endsWith(n));
const FAKE = "LD_PRELOAD=/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1 FAKETIME_TIMESTAMP_FILE=/tmp/pdpa-web/clock FAKETIME_NO_CACHE=1 FAKETIME_DONT_FAKE_MONOTONIC=1";
const secret = "local-evaluation-only-secret-000000000000";
const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (role) => { const h = `${b({ alg: "HS256", typ: "JWT" })}.${b({ role, iss: "local", iat: 1700000000, exp: 2200000000 })}`; return `${h}.${crypto.createHmac("sha256", secret).update(h).digest("base64url")}`; };
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR); execFileSync("chown", ["postgres", DIR]);
fs.writeFileSync("/tmp/pdpa-web/clock", "+0\n"); fs.writeFileSync("/tmp/pdpa-web/delay", "0\n");
const su = (c) => { const r = spawnSync("su", ["postgres", "-c", c], { stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" }); if (r.status) throw Error(r.stderr); };
const psql = (db, a) => execFileSync("psql", ["-h", DIR, "-p", PORT, "-U", "postgres", "-d", db, "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", ...a], { encoding: "utf8" });
su(`${PG}/initdb -D ${DIR}/data -A trust -U postgres`);
su(`${FAKE} ${PG}/pg_ctl -D ${DIR}/data -l ${DIR}/log -w -o "-p ${PORT} -k ${DIR} -c listen_addresses=127.0.0.1 -c timezone=UTC -c fsync=off" start`);
psql("postgres", ["-c", "create database pdpa"]);
psql("pdpa", ["-c", `create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create role authenticator login noinherit; grant anon, authenticated, service_role to authenticator;
create role supabase_auth_admin login superuser; alter role supabase_auth_admin set search_path = auth; create schema auth authorization supabase_auth_admin;`]);
const auth = nix("-auth-2.188.1") + "/bin/auth";
const env = { PATH: process.env.PATH, GOTRUE_DB_DRIVER: "postgres", DATABASE_URL: `postgres://supabase_auth_admin@127.0.0.1:${PORT}/pdpa?sslmode=disable`, API_EXTERNAL_URL: "http://127.0.0.1:54321/auth/v1", GOTRUE_API_HOST: "127.0.0.1", PORT: "9999", GOTRUE_SITE_URL: "http://localhost:3100", GOTRUE_JWT_SECRET: secret, GOTRUE_JWT_EXP: "150000000", GOTRUE_JWT_AUD: "authenticated", GOTRUE_JWT_DEFAULT_GROUP_NAME: "authenticated", GOTRUE_JWT_ADMIN_ROLES: "service_role", GOTRUE_MAILER_AUTOCONFIRM: "true", GOTRUE_EXTERNAL_EMAIL_ENABLED: "true", GOTRUE_RATE_LIMIT_TOKEN_REFRESH: "10000", GOTRUE_LOG_LEVEL: "warn" };
execFileSync(auth, ["migrate"], { env, stdio: ["ignore", "ignore", "inherit"], cwd: DIR });
psql("pdpa", ["-c", `create schema vault; create table vault.secrets (name text primary key, secret text not null);
create view vault.decrypted_secrets as select name, secret as decrypted_secret from vault.secrets; insert into vault.secrets values ('pdpa_enc_key','local-only'); create schema extensions;
grant usage on schema auth to anon, authenticated, service_role; grant execute on all functions in schema auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;`]); // Supabase's default
for (const f of fs.readdirSync(`${ROOT}/supabase/migrations`).filter((f) => f.endsWith(".sql")).sort()) psql("pdpa", ["-f", `${ROOT}/supabase/migrations/${f}`]);
psql("pdpa", ["-c", `insert into public.organisations (id, name) values ('00000000-0000-0000-0000-0000000000a1','Teras Payroll Solutions Sdn Bhd'),('00000000-0000-0000-0000-0000000000b2','Harbour Logistics Sdn Bhd');
insert into public.invitations (org_id, email, role) values ('00000000-0000-0000-0000-0000000000a1','manager@test.local','manager'),('00000000-0000-0000-0000-0000000000a1','lead@test.local','dp_lead'),('00000000-0000-0000-0000-0000000000a1','staff@test.local','staff'),('00000000-0000-0000-0000-0000000000a1','staff2@test.local','staff'),('00000000-0000-0000-0000-0000000000b2','other@test.local','manager'),('00000000-0000-0000-0000-0000000000b2','otherlead@test.local','dp_lead')`]);
fs.writeFileSync(`${DIR}/rest.conf`, `db-uri = "postgres://authenticator@127.0.0.1:${PORT}/pdpa"\ndb-schemas = "public"\ndb-anon-role = "anon"\njwt-secret = "${secret}"\ndb-max-rows = 1000\nserver-port = 3001\nserver-host = "127.0.0.1"\n`);
const log = (n) => { const f = fs.openSync(`${DIR}/${n}.log`, "a"); return ["ignore", f, f]; };
const kids = [spawn(auth, ["serve"], { env, stdio: log("auth"), cwd: DIR }), spawn(nix("-postgrest-16.4-bin") + "/bin/postgrest", [`${DIR}/rest.conf`], { stdio: log("rest") })];
const gw = http.createServer((q, s) => {
  const m = q.url.match(/^\/(auth|rest)\/v1(\/.*|\?.*|$)/); if (!m) { s.writeHead(404).end(); return; }
  const h = { ...q.headers }; if (!h.authorization && h.apikey) h.authorization = `Bearer ${h.apikey}`;
  setTimeout(() => {
  const p = http.request({ host: "127.0.0.1", port: m[1] === "auth" ? 9999 : 3001, path: m[2] || "/", method: q.method, headers: h }, (r) => { s.writeHead(r.statusCode, r.headers); r.pipe(s); });
  p.on("error", (e) => s.writeHead(502).end(String(e))); q.pipe(p);
  }, Number(fs.readFileSync("/tmp/pdpa-web/delay", "utf8")) || 0);
}).listen(54321, "127.0.0.1");
(async () => {
  for (let i = 0; i < 60; i++) { try { if ((await fetch("http://127.0.0.1:9999/health")).ok && (await fetch("http://127.0.0.1:3001/")).status < 500) break; } catch {} await new Promise((r) => setTimeout(r, 500)); }
  for (const [email, full_name] of [["manager@test.local", "Najwa"], ["lead@test.local", "Farid"], ["staff@test.local", "Siti"], ["staff2@test.local", "Ahmad"], ["other@test.local", "Mei"], ["otherlead@test.local", "Ravi"]]) {
    const r = await fetch("http://127.0.0.1:54321/auth/v1/admin/users", { method: "POST", headers: { authorization: `Bearer ${jwt("service_role")}`, "content-type": "application/json" }, body: JSON.stringify({ email, password: "local-test-only-1", email_confirm: true, user_metadata: { full_name } }) });
    if (!r.ok) throw Error(await r.text());
  }
  fs.writeFileSync("/tmp/pdpa-web/env.json", JSON.stringify({ NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: jwt("anon"), DEV_LOGIN: "true", DEV_TEST_PASSWORD: "local-test-only-1" }));
  console.log("ready");
})().catch((e) => { console.error(e); process.exit(1); });
process.on("SIGTERM", () => { kids.forEach((k) => k.kill()); try { su(`${PG}/pg_ctl -D ${DIR}/data -m immediate stop`); } catch {} process.exit(0); });
