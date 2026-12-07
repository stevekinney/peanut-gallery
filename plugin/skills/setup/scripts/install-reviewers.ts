import { execFileSync } from 'node:child_process';
import { linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const reviewers = ['junior-engineer', 'stickler'];
const usage = 'Usage: node install-reviewers.ts [--json] [--missing-only] <project-root>';

function definitionState(path: string, expected: Buffer) {
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (!entry) return 'missing';
  if (!entry.isFile()) throw new Error('Preserved existing definition at ' + path + '. Expected a real file.');
  return readFileSync(path).equals(expected) ? 'identical' : 'override';
}

function install(directory: string, missingOnly: boolean) {
  const project = realpathSync(directory);
  const gitRoot = execFileSync('git', ['-C', project, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trimEnd();
  if (realpathSync(gitRoot) !== project) throw new Error('Supply the Git worktree root: ' + gitRoot);
  const configuration = join(project, '.codex');
  const agents = join(configuration, 'agents');
  for (const path of [configuration, agents]) {
    const entry = lstatSync(path, { throwIfNoEntry: false });
    if (entry && !entry.isDirectory()) throw new Error('Expected a real directory at ' + path);
    if (!entry) mkdirSync(path, { recursive: true });
  }
  const overrides: string[] = [];
  const missing = reviewers.map(name => {
    const file = name + '.toml';
    return { file, target: join(agents, file), content: readFileSync(new URL('../reviewers/' + file, import.meta.url)) };
  }).filter(({ target, content }) => {
    const state = definitionState(target, content);
    if (state === 'override') {
      if (!missingOnly) throw new Error('Preserved existing definition at ' + target + '. Review the difference before installing.');
      overrides.push(target);
    }
    return state === 'missing';
  });

  if (missing.length) {
    const staging = mkdtempSync(join(agents, '.peanut-gallery-'));
    try {
      for (const { file, target, content } of missing) {
        const staged = join(staging, file);
        writeFileSync(staged, content);
        try {
          linkSync(staged, target);
        } catch (error) {
          if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST' && definitionState(target, content) === 'identical')) throw error;
        }
      }
    } finally {
      rmSync(staging, { recursive: true, force: true });
    }
  }
  const installed = missing.length ? 'Installed ' + missing.map(({ file }) => file).join(', ') : 'Nothing to install';
  const receipt = installed + '; ' + reviewers.length + ' reviewer definitions are present in ' + agents + '.';
  return overrides.length ? receipt + '\nPreserved project overrides that differ from the bundled definitions: ' + overrides.join(', ') : receipt;
}

const flags = new Set<string>(process.argv.slice(2).filter(parameter => parameter === '--json' || parameter === '--missing-only'));
const parameters = process.argv.slice(2).filter(parameter => !flags.has(parameter));
const structured = flags.has('--json');
const missingOnly = flags.has('--missing-only');
let exitCode = 0;
let output: string;
try {
  if (parameters.length !== 1 || !parameters[0]) throw new Error(usage);
  output = parameters[0] === '--help' ? usage : install(parameters[0], missingOnly);
} catch (error) {
  exitCode = 1;
  output = error instanceof Error ? error.message : String(error);
}
process.exitCode = exitCode;
if (structured) console.log(JSON.stringify({ exitCode, output }));
else if (exitCode) console.error(output);
else console.log(output);
