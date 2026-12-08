import { parseArgs } from "node:util";
import {
  checkDraftsFolder,
  folderPrecondition,
  gitRepository,
  baseReferenceExists,
  resolveBaseReference,
} from "./readiness.ts";
import { loadConfiguration, projectRoot } from "../../setup/scripts/project-configuration.ts";

function usage(message: string): never {
  console.error(
    `${message}\nUsage: node check-drafts.ts <folder> [--repository <path>] [--base-reference <ref>] [--status ready|backlog] [--helper <name>] [--json]`,
  );
  process.exit(2);
}
let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: {
      repository: { type: "string", default: "." },
      "base-reference": { type: "string" },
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
let configuration;
try {
  configuration = loadConfiguration(projectRoot(root));
} catch (error) {
  console.error(`Refused: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(3);
}
const baseReference =
  parsed.values["base-reference"] ?? resolveBaseReference(root, configuration.baseBranch);
if (!baseReference || !baseReferenceExists(root, baseReference)) {
  console.error(
    `Refused: base reference ${baseReference ?? "(none)"} is unavailable in ${root}. Pass --base-reference <ref>.`,
  );
  process.exit(3);
}
const result = checkDraftsFolder(folder, gitRepository(root, baseReference), {
  status,
  helpers,
  labelGroups: configuration.tracker.labelGroups,
});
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
