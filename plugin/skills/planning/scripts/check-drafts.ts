import { parseArgs } from "node:util";
import {
  checkDraftsFolder,
  folderPrecondition,
  gitRepository,
  mainReferenceExists,
  resolveMainReference,
} from "./readiness.ts";

function usage(message: string): never {
  console.error(
    `${message}\nUsage: node plugin/skills/planning/scripts/check-drafts.ts <folder> [--repository <path>] [--main-reference <ref>] [--status ready|backlog] [--helper <name>] [--json]`,
  );
  process.exit(2);
}
let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: {
      repository: { type: "string", default: "." },
      "main-reference": { type: "string" },
      status: { type: "string", default: "ready" },
      helper: { type: "string", multiple: true },
      json: { type: "boolean", default: false },
    },
  });
} catch (error) {
  usage(error instanceof Error ? error.message : String(error));
}
const [folder, ...extra] = parsed.positionals;
if (!folder || extra.length) usage("Give exactly one drafts folder.");
const status = parsed.values.status;
if (status !== "ready" && status !== "backlog") usage("Status must be ready or backlog.");
const helpers = parsed.values.helper ?? [];
const refusal = folderPrecondition(folder, helpers);
if (refusal) {
  console.error(`Refused: ${refusal}`);
  process.exit(3);
}
const root = parsed.values.repository!;
const mainReference =
  parsed.values["main-reference"] ?? resolveMainReference(root);
if (!mainReference || !mainReferenceExists(root, mainReference)) {
  console.error(
    `Refused: main reference ${mainReference ?? "(none)"} is unavailable in ${root}.`,
  );
  process.exit(3);
}
const result = checkDraftsFolder(folder, gitRepository(root, mainReference), { status, helpers });
if (parsed.values.json) {
  console.log(JSON.stringify(result));
  process.exit(result.findings.length ? 1 : 0);
}
const files = new Set(result.findings.map((finding) => finding.file));
const scope = `${result.issues} issue drafts${result.project ? " and a project" : ""} in ${folder}`;
if (!result.findings.length) {
  console.log(`PASS: every structural rule passes for ${scope}.`);
  process.exit(0);
}
console.log(
  `FAIL: ${result.findings.length} problem${result.findings.length === 1 ? "" : "s"} in ${files.size} file${files.size === 1 ? "" : "s"} (${scope}).`,
);
for (const file of [...files].sort()) {
  console.log(`\n${file}`);
  for (const finding of result.findings.filter(
    (candidate) => candidate.file === file,
  ))
    console.log(`  [${finding.rule}] ${finding.message}`);
}
process.exit(1);
