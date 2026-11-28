import { execFileSync } from 'node:child_process';
import { linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const reviewers = ['junior-engineer', 'stickler', 'visual-reviewer'];
const usage = 'Usage: node install-reviewers.ts [--json] <project-root>';

function existingMatches(path: string, expected: Buffer) {
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (!entry) return false;
  if (!entry.isFile() || !readFileSync(path).equals(expected)) {
    throw new Error('Preserved existing definition at ' + path + '. Review the difference before installing.');
  }
  return true;
}

function install(directory: string) {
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
  const missing = reviewers.map(name => {
    const file = name + '.toml';
    return { file, target: join(agents, file), content: readFileSync(new URL('../reviewers/' + file, import.meta.url)) };
  }).filter(({ target, content }) => !existingMatches(target, content));

  if (missing.length) {
    const staging = mkdtempSync(join(agents, '.peanut-gallery-'));
    try {
      for (const { file, target, content } of missing) {
        const staged = join(staging, file);
        writeFileSync(staged, content);
        try {
          linkSync(staged, target);
        } catch (error) {
          if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST' && existingMatches(target, content))) throw error;
        }
      }
    } finally {
      rmSync(staging, { recursive: true, force: true });
    }
  }
  return 'Verified three project reviewers in ' + agents;
}

const parameters = process.argv.slice(2);
const structured = parameters[0] === '--json';
if (structured) parameters.shift();
let exitCode = 0;
let output: string;
try {
  if (parameters.length !== 1 || !parameters[0]) throw new Error(usage);
  output = parameters[0] === '--help' ? usage : install(parameters[0]);
} catch (error) {
  exitCode = 1;
  output = error instanceof Error ? error.message : String(error);
}
process.exitCode = exitCode;
if (structured) console.log(JSON.stringify({ exitCode, output }));
else if (exitCode) console.error(output);
else console.log(output);
