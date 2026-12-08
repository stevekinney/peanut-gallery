import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const source = new URL('../plugin/agents/', import.meta.url);
const destination = new URL('../plugin/skills/setup/reviewers/', import.meta.url);
// Codex reviewers run on the session's own model, so no model is named here. A project that wants
// a specific one adds `model = "…"` to its copy under .codex/agents/.
const efforts = {
  'junior-engineer': 'medium',
  'stickler': 'high',
};
// The installer's upgrade mode replaces a project file only when it matches a definition some version shipped.
const earlierFile = new URL('../plugin/skills/setup/scripts/earlier-reviewers.json', import.meta.url);
const earlier: Record<string, string[]> = JSON.parse(readFileSync(earlierFile, 'utf8'));
const checking = process.argv[2] === '--check';
if (process.argv.length !== (checking ? 3 : 2)) throw new Error('Usage: node scripts/generate-reviewers.ts [--check]');

const expected = Object.keys(efforts).sort();
function checkNames(directory: URL, extension: string) {
  const files = readdirSync(directory).sort();
  if (files.join() !== expected.map(name => name + extension).join()) {
    throw new Error('Unexpected reviewer inventory in ' + directory.pathname);
  }
}
checkNames(source, '.md');
for (const [name, effort] of Object.entries(efforts)) {
  const definition = readFileSync(new URL(name + '.md', source), 'utf8');
  const parts = /^---\n([\s\S]+?)\n---\n\n([\s\S]+)$/.exec(definition);
  if (!parts) throw new Error('Invalid reviewer definition: ' + name);
  const fields = Object.fromEntries(parts[1].split('\n').map(line => {
    const index = line.indexOf(': ');
    if (index < 1) throw new Error('Invalid reviewer field: ' + line);
    return [line.slice(0, index), line.slice(index + 2)];
  }));
  if (fields.name !== name || !fields.description) throw new Error('Invalid identity: ' + name);
  const lines = Object.entries({
    name, description: fields.description + ' Launch from a read-only Codex session so the reviewer inherits that sandbox.',
    model_reasoning_effort: effort, developer_instructions: parts[2].trim(),
  }).map(([key, value]) => key + ' = ' + JSON.stringify(value));
  const content = lines.join('\n') + '\n';
  const file = new URL(name + '.toml', destination);
  const previous = readFileSync(file, 'utf8');
  if (!checking && previous !== content) {
    // Record the definition being replaced, so projects that still hold it can be upgraded safely.
    const hash = createHash('sha256').update(previous).digest('hex');
    earlier[name + '.toml'] = [...new Set([...(earlier[name + '.toml'] ?? []), hash])].sort();
    writeFileSync(earlierFile, JSON.stringify(earlier, null, 2) + '\n');
    writeFileSync(file, content);
  }
  else if (readFileSync(file, 'utf8') !== content) throw new Error('Regenerate ' + join('reviewers', name + '.toml'));
}
checkNames(destination, '.toml');
