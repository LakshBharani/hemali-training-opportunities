import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const workerPath = resolve(projectRoot, "dist/server/index.js");
const manifestPath = resolve(projectRoot, "dist/.openai/hosting.json");

const [source, manifest] = await Promise.all([
  readFile(workerPath, "utf8"),
  readFile(manifestPath, "utf8"),
]);
JSON.parse(manifest);

// A data URL forces ESM parsing even though the generated output has no package.json.
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const workerModule = await import(moduleUrl);
assert.equal(
  typeof workerModule.default?.fetch,
  "function",
  `${pathToFileURL(workerPath)} must export default.fetch`,
);

const objects = new Map();
const bucket = {
  async get(key) {
    const value = objects.get(key);
    return value === undefined ? null : { json: async () => structuredClone(value) };
  },
  async put(key, value) {
    objects.set(key, JSON.parse(value));
  },
};
const refresh = {
  rows: [
    {
      id: "duplicate-id-from-another-source",
      org: "Magnetic Speaking",
      title: "Public Speaking Trainer / Coach",
      source: "https://example.com/reposted-role",
      firstSeen: "2026-11-01",
      lastChecked: "2026-11-01",
    },
    {
      id: "new-test-role",
      org: "Test Organization",
      title: "Leadership Facilitator",
      source: "https://example.com/new-role",
      firstSeen: "2026-11-01",
      lastChecked: "2026-11-01",
    },
  ],
  refreshedAt: "2026-11-01T12:00:00Z",
};
const putResponse = await workerModule.default.fetch(
  new Request("https://example.test/api/findings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(refresh),
  }),
  { BUCKET: bucket },
);
assert.equal(putResponse.status, 200);
const putResult = await putResponse.json();
assert.equal(putResult.count, 13, "partial refresh must preserve prior rows");
assert.equal(putResult.added, 1, "only the genuinely new row should be added");
assert.equal(putResult.deduplicated, 1, "same organization and title must deduplicate");
const merged = objects.get("findings/current");
assert.equal(merged.rows.find((row) => row.org === "Magnetic Speaking").id, "magnetic-speaking");
assert.equal(merged.rows.find((row) => row.org === "Magnetic Speaking").firstSeen, "2026-10-29");
assert.ok(merged.rows.some((row) => row.id === "pleasanton-lead"), "unseen old rows must remain");
const trackingResponse = await workerModule.default.fetch(
  new Request("https://example.test/api/tracking/new-test-role", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://example.test",
      "oai-authenticated-user-id": "test-user",
    },
    body: JSON.stringify({ status: "Closed" }),
  }),
  { BUCKET: bucket },
);
assert.equal(trackingResponse.status, 200);
assert.equal((await trackingResponse.json()).status, "Closed");

console.log("Artifact is valid; refresh merge and Closed tracking are verified");
