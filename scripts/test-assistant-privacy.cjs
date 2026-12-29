// Proves in a real browser what the AI assistant does with chat messages, and who sees it.
// LOCAL ONLY: it talks to a pretend Supabase on this computer, never to the real one.
//
//   node scripts/test-assistant-privacy.cjs --build [folder for the evidence]
//
// Needs Playwright (not part of the app). The build must be made with the same settings as ENV below (this script
// builds it for you with --build).
const assert = require("node:assert/strict"), http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, ".."), OUT = path.resolve(process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "/tmp/assistant-privacy"), APP = "http://localhost:3210", DB = 54399;
const ENV = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: `http://localhost:${DB}`, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "local-test-only", DEV_LOGIN: "", NEXT_TELEMETRY_DISABLED: "1" };
fs.mkdirSync(OUT, { recursive: true });

// ---- a pretend Supabase that writes down everything it is sent ----
const PEOPLE = { staff: "Siti", dp_lead: "Farid", manager: "Najwa" };
const uid = { staff: "00000000-0000-4000-8000-000000000001", dp_lead: "00000000-0000-4000-8000-000000000002", manager: "00000000-0000-4000-8000-000000000003" };
const SETS = [{ id: "00000000-0000-4000-8000-0000000000a1", name: "Payroll records" }, { id: "00000000-0000-4000-8000-0000000000a2", name: "Staff records" }, { id: "00000000-0000-4000-8000-0000000000a3", name: "Client contact list" }];
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
const token = (role) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: uid[role], role: "authenticated", aud: "authenticated", exp: 2200000000 })}.${b64("not-a-real-signature")}`;
const roleOf = (req) => { try { const { sub } = JSON.parse(Buffer.from(req.headers.authorization.split(".")[1], "base64url")); return Object.keys(uid).find((r) => uid[r] === sub); } catch { return null; } };
const received = [];
const db = http.createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    received.push({ method: req.method, url: req.url, body });
    const role = roleOf(req), url = new URL(req.url, "http://x"), one = /vnd\.pgrst\.object/.test(req.headers.accept ?? "");
    const send = (v) => { res.writeHead(200, { "content-type": "application/json", "content-range": "*/0", "access-control-allow-origin": "*", "access-control-allow-headers": "*" }); res.end(JSON.stringify(v)); };
    if (url.pathname === "/auth/v1/user") return send({ id: uid[role], aud: "authenticated", role: "authenticated", email: `${role}@test.local` });
    if (url.pathname === "/rest/v1/profiles") { const p = { id: uid[role], email: `${role}@test.local`, full_name: PEOPLE[role], role, org_id: "o1", is_active: true, organisations: { name: "Teras Payroll Solutions" } }; return send(one || /id=eq/.test(req.url) && !/vnd/.test(req.headers.accept ?? "") ? (one ? p : [p]) : [p]); }
    if (url.pathname === "/rest/v1/rpc/list_data_set_names") return send(SETS);
    if (url.pathname === "/rest/v1/rpc/report_incident") return send("00000000-0000-4000-8000-0000000000ff");
    if (url.pathname === "/rest/v1/incidents" && one) return send({ code: "INC-099" });
    return send([]);
  });
});

const checks = [], ok = (name, good, detail = "") => { checks.push({ name, good, detail }); console.log(`${good ? "PASS" : "FAIL"}  ${name}${good ? "" : `\n      ${detail}`}`); };

(async () => {
  if (process.env.BUILD || process.argv.includes("--build")) execFileSync("npx", ["next", "build"], { cwd: ROOT, env: ENV, stdio: "ignore" });
  await new Promise((r) => db.listen(DB, r));
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3210"], { cwd: ROOT, env: ENV });
  let appLog = ""; app.stdout.on("data", (c) => (appLog += c)); app.stderr.on("data", (c) => (appLog += c));
  for (let i = 0; i < 60; i++) { try { await fetch(`${APP}/sign-in`); break; } catch { await new Promise((r) => setTimeout(r, 250)); } }
  const browser = await chromium.launch();
  const person = async (role, options = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce", timezoneId: "Asia/Kuala_Lumpur", ...options });
    const session = { access_token: token(role), refresh_token: "x", token_type: "bearer", expires_in: 9e6, expires_at: 2200000000, user: { id: uid[role], email: `${role}@test.local` } };
    await ctx.addCookies([{ name: "sb-localhost-auth-token", value: `base64-${b64(session)}`, url: APP }]);
    const page = await ctx.newPage(), sent = [];
    // Everything the browser sends: pages, scripts, data, beacons and live connections.
    ctx.on("request", (r) => sent.push({ time: new Date().toISOString(), method: r.method(), url: r.url(), type: r.resourceType(), headers: JSON.stringify(r.headers()), body: r.postDataBuffer()?.toString("utf8") ?? "" }));
    page.on("websocket", (w) => { sent.push({ time: new Date().toISOString(), method: "WS", url: w.url(), type: "websocket", headers: "", body: "" }); w.on("framesent", (f) => sent.push({ time: new Date().toISOString(), method: "WS", url: w.url(), type: "websocket message", headers: "", body: String(f.payload) })); });
    const errors = []; page.on("pageerror", (e) => errors.push(String(e))); page.on("console", (m) => sent.push({ console: true, body: m.text(), url: "", headers: "" }));
    await page.goto(`${APP}/report`); await page.waitForLoadState("networkidle");
    return { ctx, page, sent, errors };
  };
  // Every place in the browser where a page can keep something.
  const stored = (ctx, page) => page.evaluate(async () => {
    const dbs = indexedDB.databases ? await indexedDB.databases() : [];
    const cached = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) cached.push(r.url);
    return JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage }, dbs, cached, history: history.state, address: location.href, title: document.title });
  }).then(async (s) => s + JSON.stringify(await ctx.cookies()));
  const has = (list, words) => list.filter((r) => words.some((w) => [r.url, r.headers, r.body].some((x) => { let d = x; try { d = decodeURIComponent(x); } catch {} return x.includes(w) || d.includes(w); })));

  try {
    // ---- 1. Staff: a whole chat ----
    const { ctx, page, sent, errors } = await person("staff");
    const chat = page.getByRole("region", { name: /AI assistant/ }), box = page.getByLabel("Message to the assistant");
    const say = async (text) => { await box.fill(text); await box.press("Enter"); await chat.locator(".ast-wait").waitFor({ state: "detached" }); await page.waitForTimeout(60); };
    const press = async (name) => { await chat.getByRole("button", { name }).click(); await page.waitForTimeout(150); };
    ok("Staff see the assistant, marked Beta", await chat.isVisible() && /Beta/.test(await chat.innerText()));
    await page.screenshot({ path: `${OUT}/1-start.png` });

    // Made-up words that can only come from the chat, so they are easy to look for.
    const QUESTION_WORD = "zebrafishquestion", REPORT_WORD = "Kumquatco", DONE_WORD = "platypusrecall";
    const chatStart = sent.length;
    await say(`what is the penalty ${QUESTION_WORD}`);
    ok("It answers a question from the checked answers, with the source", /RM250,000/.test(await chat.innerText()) && /Guideline, 2\.2/.test(await chat.innerText()));
    // The models are loaded now. Cut the browser off from every network: the chat must still work.
    await page.waitForLoadState("networkidle"); await ctx.setOffline(true);
    const before = sent.length;
    await say(`I sent the payroll records to the wrong client at ${REPORT_WORD}, IC 900101-14-5678`);
    const suggestion = await chat.innerText();
    ok("With the network cut off, it still reads the message and suggests the type", /Sent to the wrong person.*I'm (quite sure|not certain)/s.test(suggestion), suggestion);
    ok("It hides an IC number typed by mistake", /number hidden/.test(suggestion) && !(await page.locator("body").innerText()).includes("5678"));
    await page.screenshot({ path: `${OUT}/2-suggestion.png` });
    ok("It has not chosen the type by itself", await page.locator('input[name="type"]:checked').count() === 0);
    await press("Yes, that's right"); await say("yesterday 3pm"); await press("Yes, Payroll records"); await say(`I asked them to delete it ${DONE_WORD}`);
    await page.screenshot({ path: `${OUT}/3-form-filled.png` });
    const form = await page.evaluate(() => { const f = new FormData(document.querySelector(".rep-form")); return Object.fromEntries([...f].map(([k, v]) => [k, String(v)])); });
    ok("The form is filled in from the chat", form.type === "wrong_recipient" && form.time === "15:00" && form.sets === SETS[0].id && form.description.includes(REPORT_WORD) && form.description.includes(DONE_WORD) && !form.description.includes("5678"), JSON.stringify(form));
    await ctx.setOffline(false); await page.waitForTimeout(1500);

    const words = [QUESTION_WORD, REPORT_WORD, DONE_WORD, "5678"];
    const during = sent.slice(chatStart).filter((r) => !r.console);
    ok("Nothing typed in the chat was sent by the browser", has(sent.filter((r) => !r.console), words).length === 0, JSON.stringify(has(sent, words)).slice(0, 400));
    ok("Nothing typed in the chat was written to the browser's console", has(sent.filter((r) => r.console), words).length === 0);
    ok("Nothing typed in the chat reached the database", has(received.map((r) => ({ ...r, headers: "" })), words).length === 0);
    ok("Nothing typed in the chat is in the app's server log", !words.some((w) => appLog.includes(w)));
    const kept = await stored(ctx, page);
    ok("Nothing typed in the chat is kept in the browser (local and session storage, databases, cache, cookies, address)", !words.some((w) => kept.includes(w)), kept.slice(0, 400));
    const hosts = [...new Set(sent.filter((r) => /^(http|ws)/.test(r.url)).map((r) => new URL(r.url).host))];
    ok("The browser contacted only the app and its database", hosts.every((h) => ["localhost:3210", `localhost:${DB}`].includes(h)), hosts.join(", "));
    ok("Nothing was reported before the person pressed Send report", !received.some((r) => r.url.includes("report_incident")));
    const sendStart = sent.length;

    // ---- 2. Sending the report: now the reviewed text, and only that, is saved ----
    await page.getByRole("button", { name: "Send report" }).click(); await page.locator(".rep-sent").waitFor(); await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/4-sent.png` });
    const saved = received.filter((r) => r.url.includes("report_incident"));
    ok("Send report saves the reviewed form (this also proves that the search above would find a leak)", saved.length === 1 && saved[0].body.includes(REPORT_WORD) && has(sent.filter((r) => !r.console), [REPORT_WORD]).length > 0);
    ok("The question asked in the chat is not saved with the report", !received.some((r) => r.body.includes(QUESTION_WORD)) && has(sent, [QUESTION_WORD]).length === 0);
    ok("The app's server log still has none of it", !words.some((w) => appLog.includes(w)));
    await page.reload(); await page.waitForLoadState("networkidle");
    ok("After reloading the page the chat is empty", !(await page.locator("body").innerText()).includes(QUESTION_WORD) && await page.locator(".ast-me").count() === 0);
    ok("No errors on the page", errors.length === 0, errors.join("\n"));
    fs.writeFileSync(`${OUT}/browser-requests.csv`, "time,step,method,type,address,characters sent,contains chat text\n" + sent.map((r, i) => ({ ...r, step: i < chatStart ? "page opens" : i < before ? "first question" : i < sendStart ? "chat with the network cut off" : "Send report pressed" })).filter((r) => !r.console).map((r) => [r.time, r.step, r.method, r.type, r.url.split("?")[0], r.body.length, has([r], words).length ? "yes" : "no"].join(",")).join("\n") + "\n");
    fs.writeFileSync(`${OUT}/what-the-database-received.json`, JSON.stringify(received.filter((r) => r.body), null, 2));
    console.log(`      (${during.length} requests while chatting, ${sent.filter((r) => !r.console).length} in all)`);
    await ctx.close();

    // ---- 2b. The "Tell me what happened" bar on Home: handed to the assistant in this tab's memory only ----
    {
      const BAR_WORD = "Rambutanbhd", TYPED_ONLY = "axolotldraft", { ctx: c, page: p, sent: s, errors: e } = await person("staff"), n = received.length, bar = p.getByLabel(/Tell the AI assistant what happened/);
      await p.goto(`${APP}/home`); await p.waitForLoadState("networkidle"); const tour = p.getByText("Skip tour"); await tour.waitFor({ timeout: 3000 }).then(() => tour.click()).catch(() => {}); const from = s.length;
      // typed and then left: the ordinary link to the form must not carry it either
      await bar.fill(`draft ${TYPED_ONLY}`); await p.getByRole("link", { name: "Or fill in the form yourself" }).click(); await p.waitForURL("**/report"); await p.waitForTimeout(800);
      ok("Home bar: text typed but not sent goes nowhere", await p.locator(".ast-me").count() === 0);
      await p.goto(`${APP}/home`); await p.waitForLoadState("networkidle");
      await bar.pressSequentially(`I sent the payroll records to the wrong client at ${BAR_WORD}`); await bar.press("Enter"); await p.waitForURL("**/report"); await p.locator(".ast-me").first().waitFor(); await p.locator(".ast-wait").waitFor({ state: "detached" }); await p.waitForTimeout(1500);
      const talk = await p.getByRole("region", { name: /AI assistant/ }).innerText();
      ok("Home bar: the assistant gets the text, once, and answers it", talk.split(BAR_WORD).length === 2 && await p.locator(".ast-me").count() === 1 && /Sent to the wrong person/.test(talk), talk);
      const w = [BAR_WORD, TYPED_ONLY]; await p.screenshot({ path: `${OUT}/2b-from-home.png` });
      ok("Home bar: the browser sent none of it", s.length > from && has(s, w).length === 0, JSON.stringify(has(s, w)).slice(0, 400));
      ok("Home bar: none of it reached the database or the app's server log", has(received.slice(n).map((r) => ({ ...r, headers: "" })), w).length === 0 && !w.some((x) => appLog.includes(x)));
      const k = await stored(c, p); ok("Home bar: none of it is kept in the browser (storage, databases, cache, cookies, address, history)", !w.some((x) => k.includes(x)), k.slice(0, 400));
      await p.goBack(); await p.waitForURL("**/home"); await p.waitForTimeout(500); const again = await bar.inputValue(); await p.goForward(); await p.waitForURL("**/report"); await p.waitForTimeout(800);
      ok("Home bar: going back and forward does not send it again", again === "" && await p.locator(".ast-me").count() === 0, `bar: "${again}", messages: ${await p.locator(".ast-me").count()}`);
      await p.goto(`${APP}/home`); await bar.fill(`again ${BAR_WORD}`); await bar.press("Enter"); await p.waitForURL("**/report"); await p.locator(".ast-me").first().waitFor(); await p.reload(); await p.waitForLoadState("networkidle"); await p.waitForTimeout(500);
      ok("Home bar: after a reload it is gone", !(await p.locator("body").innerText()).includes(BAR_WORD));
      ok("Home bar: no errors on the page", e.length === 0, e.join("\n")); await c.close();
    }

    // ---- 3. The other roles: the same form, by hand, without the assistant ----
    for (const role of ["dp_lead", "manager"]) {
      const { ctx: c, page: p, sent: s, errors: e } = await person(role), n = received.length;
      ok(`${role}: no assistant on the page`, await p.getByText("AI assistant").count() === 0 && await p.getByLabel("Message to the assistant").count() === 0);
      ok(`${role}: the models are not downloaded`, !s.some((r) => /model/.test(r.url)));
      await p.getByLabel("One-line summary").fill("Payroll file left on the printer"); await p.getByLabel("What happened, and what you have done so far").fill("A payroll file was left on the shared printer overnight.");
      await p.getByRole("button", { name: "Just now" }).click(); await p.getByText("Other", { exact: true }).click(); await p.getByText("Payroll records").click();
      await p.screenshot({ path: `${OUT}/5-${role}.png` });
      await p.getByRole("button", { name: "Send report" }).click(); await p.locator(".rep-sent").waitFor();
      ok(`${role}: the form works by hand`, received.slice(n).some((r) => r.url.includes("report_incident") && r.body.includes("shared printer")) && !e.length, e.join("\n"));
      await c.close();
    }

    // ---- 4. Phone ----
    const phone = await person("staff", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const wide = await phone.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok("Phone: nothing is wider than the screen", wide <= 0, `${wide}px too wide`);
    await phone.page.getByLabel("Message to the assistant").fill("laptop syarikat kena curi semalam"); await phone.page.getByRole("button", { name: "Send message" }).click(); await phone.page.getByRole("button", { name: "Ya, betul" }).waitFor();
    await phone.page.screenshot({ path: `${OUT}/6-phone.png` });

    // ---- 5. Ordinary conversations, for the pictures ----
    const talk = async (name, lines) => {
      const { ctx: c, page: p } = await person("staff"), input = p.getByLabel("Message to the assistant");
      for (const [i, line] of lines.entries()) {
        await input.fill(line); await input.press("Enter"); await p.locator(".ast-wait").waitFor({ state: "detached" }); await p.waitForTimeout(700);
        if (i === 1) await p.screenshot({ path: `${OUT}/${name}-suggestion.png` });
      }
      await p.screenshot({ path: `${OUT}/${name}-filled.png` });
      await p.getByRole("button", { name: "Send report" }).scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}/${name}-filled-below.png` });
      await c.close();
    };
    await Promise.all([
      talk("7-english", ["What counts as a breach?", "I emailed the payroll file to the wrong client", "yes", "yesterday 3pm", "yes", "I asked the client to delete it"]),
      talk("8-malay", ["Perlu lapor kalau tak pasti?", "Laptop syarikat kena curi dalam kereta", "betul", "semalam 8 malam", "tak pasti", "saya sudah lapor polis"]),
    ]);
  } catch (e) { ok("The test ran to the end", false, e.stack + appLog.slice(-800)); }
  fs.writeFileSync(`${OUT}/checks.csv`, "result,check\n" + checks.map((c) => `${c.good ? "pass" : "FAIL"},"${c.name.replaceAll('"', '""')}"`).join("\n") + "\n");
  await browser.close(); app.kill(); db.close(); db.closeAllConnections();
  const bad = checks.filter((c) => !c.good).length;
  console.log(`\n${checks.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
