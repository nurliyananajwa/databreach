// Tests the real Node-to-Python bridge with no Supabase credentials.
const assert = require("node:assert/strict");
const { test, after } = require("node:test");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const out = fs.mkdtempSync(path.join(root, ".nlp-bridge-"));
after(() => fs.rmSync(out, { recursive: true, force: true }));
execFileSync(process.execPath, [
  require.resolve("typescript/bin/tsc"), "lib/python-nlp.ts",
  "--module", "commonjs", "--moduleResolution", "node", "--target", "ES2022",
  "--esModuleInterop", "--skipLibCheck", "--outDir", out
], { cwd: root, stdio: "inherit" });
const { classifyLocally, localNlpEnabled } = require(path.join(out, "python-nlp.js"));
delete process.env.VERCEL;
process.env.NODE_ENV = "development";
process.env.PYTHON_NLP = "true";
const python = process.env.PYTHON_NLP_COMMAND || "python";
process.env.PYTHON_NLP_COMMAND = python;

test("local bridge returns a validated prediction from real Python", async () => {
  assert.equal(localNlpEnabled(), true);
  const result = await classifyLocally("Ransomware encrypted the payroll drive and demanded a ransom.");
  assert.deepEqual(result, { type: "malware", reason: "suggestion" });
});
test("uncertain text is not forced into a category", async () => {
  const result = await classifyLocally("We are not sure whether the payroll records were affected.");
  assert.equal(result.type, null);
  assert.notEqual(result.reason, "unavailable");
});
test("disabled and production modes never run the interpreter", async () => {
  process.env.PYTHON_NLP = "false";
  assert.equal(localNlpEnabled(), false);
  assert.equal((await classifyLocally("example")).reason, "unavailable");
  process.env.PYTHON_NLP = "true";
  process.env.NODE_ENV = "production";
  assert.equal(localNlpEnabled(), false);
  assert.equal((await classifyLocally("example")).reason, "unavailable");
  process.env.NODE_ENV = "development";
});
test("oversized text and missing Python safely fail", async () => {
  assert.equal((await classifyLocally("x".repeat(4162))).reason, "unavailable");
  process.env.PYTHON_NLP_COMMAND = "__nonexistent_python_test__";
  try {
    assert.deepEqual(await classifyLocally("Example report"), { type: null, reason: "unavailable" });
  } finally {
    process.env.PYTHON_NLP_COMMAND = python;
  }
  assert.equal((await classifyLocally("Ransomware encrypted the payroll drive and demanded a ransom.")).type, "malware");
});
