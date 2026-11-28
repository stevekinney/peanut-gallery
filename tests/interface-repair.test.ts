import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const checker = fileURLToPath(new URL('../plugin/skills/interface-evidence/scripts/check-repair.ts', import.meta.url));
const before = 'a'.repeat(40);
const revision = 'b'.repeat(40);
const narrow = { id: 'phone', route: '/discovery', state: 'populated', fixture: 'discovery',
  viewport: '768x1024', theme: 'light' };
const embedded = { ...narrow, id: 'embedded', fixture: 'discovery in a narrow container',
  viewport: '1280x1024', theme: 'dark' };

test('UI repair handoff requires fresh browser evidence and full-screen review for each affected case', () => {
  const directory = mkdtempSync(join(tmpdir(), 'peanut-gallery-repair-test-'));
  try {
    const plan = join(directory, 'plan.json');
    const receipt = join(directory, 'receipt.json');
    writeFileSync(plan, JSON.stringify({ before, cases: [narrow, embedded] }));
    for (const name of ['browser.json', 'phone.png', 'embedded.png', 'review.md']) writeFileSync(join(directory, name), 'evidence');

    function accepted(row: typeof narrow) {
      const run = { command: 'browser check', exit: 0, observation: 'The expected state rendered and worked.', artifact: 'browser.json' };
      const capture = row.id + '.png';
      return { ...row, geometry: run, interaction: run, accessibility: run, capture,
        review: { capture, artifact: 'review.md', reviewer: 'visual reviewer', verdict: 'pass', observation: 'Full screen inspected.' } };
    }
    const phone = accepted(narrow);
    const desktop = accepted(embedded);
    function replay(cases: unknown[], observedRevision = revision) {
      writeFileSync(receipt, JSON.stringify({ revision: observedRevision, cases }));
      const result = spawnSync(process.execPath, [checker, plan, receipt, revision], { encoding: 'utf8' });
      return { code: result.status, ...JSON.parse(result.stdout) };
    }
    assert.equal(replay([phone, desktop]).code, 0);
    assert.match(replay([phone, desktop], before).blockers.join(), /different candidate/);
    assert.match(replay([phone]).blockers.join(), /embedded: missing/);
    assert.match(replay([phone, { ...desktop, theme: 'light' }]).blockers.join(), /mismatched state/);
    assert.match(replay([phone, { ...desktop, interaction: undefined }]).blockers.join(), /interaction/);
    assert.match(replay([phone, { ...desktop, accessibility: { ...desktop.accessibility, exit: 1 } }]).blockers.join(), /accessibility/);
    assert.match(replay([phone, { ...desktop, geometry: { ...desktop.geometry, artifact: 'absent.json' } }]).blockers.join(), /geometry/);
    assert.match(replay([phone, { ...desktop, review: { ...desktop.review, verdict: 'block' } }]).blockers.join(), /full-screen review/);
    assert.match(replay([phone, { ...desktop, review: { ...desktop.review, capture: 'phone.png' } }]).blockers.join(), /full-screen review/);
    assert.equal(replay([phone, desktop, desktop]).code, 2);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
