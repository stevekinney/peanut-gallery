import { execFileSync } from 'node:child_process';
import { linkSync, lstatSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bundled, definitionState, retired, reviewers } from './reviewer-definitions.ts';

const usage = 'Usage: node install-reviewers.ts [--json] [--missing-only | --upgrade] <project-root>';

function install(directory: string, missingOnly: boolean, upgrade: boolean) {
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
  const outdated: { file: string; target: string; content: Buffer }[] = [];
  const missing = reviewers.map(name => {
    const file = name + '.toml';
    return { file, target: join(agents, file), content: bundled(file) };
  }).filter(definition => {
    const state = definitionState(definition.target, definition.file, definition.content);
    // An upgrade replaces a file only when it is byte-for-byte one an earlier version shipped.
    if (state === 'earlier-version' && upgrade) outdated.push(definition);
    else if (state === 'earlier-version' || state === 'customized') {
      if (!missingOnly && !upgrade) throw new Error('Preserved existing definition at ' + definition.target + '. Review the difference before installing.');
      overrides.push(definition.target);
    }
    return state === 'missing';
  });
  const removed: string[] = [];
  const changes = missing.length + outdated.length;

  if (changes) {
    const staging = mkdtempSync(join(agents, '.peanut-gallery-'));
    try {
      for (const { file, target, content } of missing) {
        const staged = join(staging, file);
        writeFileSync(staged, content);
        try {
          linkSync(staged, target);
        } catch (error) {
          if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST' && definitionState(target, file, content) === 'current')) throw error;
        }
      }
      for (const { file, target, content } of outdated) {
        const staged = join(staging, file);
        writeFileSync(staged, content);
        renameSync(staged, target);
      }
    } finally {
      rmSync(staging, { recursive: true, force: true });
    }
  }
  if (upgrade) {
    for (const name of retired) {
      const file = name + '.toml';
      const target = join(agents, file);
      const state = definitionState(target, file);
      if (state === 'earlier-version') {
        rmSync(target);
        removed.push(file);
      } else if (state === 'customized') overrides.push(target);
    }
  }
  const installed = missing.length ? 'Installed ' + missing.map(({ file }) => file).join(', ') : 'Nothing to install';
  const lines = [installed + '; ' + reviewers.length + ' reviewer definitions are present in ' + agents + '.'];
  if (outdated.length) lines.push('Replaced unedited definitions from an earlier version: ' + outdated.map(({ file }) => file).join(', '));
  if (removed.length) lines.push('Removed unedited definitions for retired reviewers: ' + removed.join(', '));
  if (overrides.length) lines.push('Preserved project overrides that differ from the bundled definitions: ' + overrides.join(', '));
  return lines.join('\n');
}

const flags = new Set<string>(process.argv.slice(2).filter(parameter => ['--json', '--missing-only', '--upgrade'].includes(parameter)));
const parameters = process.argv.slice(2).filter(parameter => !flags.has(parameter));
const structured = flags.has('--json');
const missingOnly = flags.has('--missing-only');
const upgrade = flags.has('--upgrade');
let exitCode = 0;
let output: string;
try {
  if (parameters.length !== 1 || !parameters[0] || (missingOnly && upgrade)) throw new Error(usage);
  output = parameters[0] === '--help' ? usage : install(parameters[0], missingOnly, upgrade);
} catch (error) {
  exitCode = 1;
  output = error instanceof Error ? error.message : String(error);
}
process.exitCode = exitCode;
if (structured) console.log(JSON.stringify({ exitCode, output }));
else if (exitCode) console.error(output);
else console.log(output);
