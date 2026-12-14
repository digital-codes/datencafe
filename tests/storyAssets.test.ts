import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { validateDesign, DESIGN_VERSION } from '@/services/designDoc';
import nodeTypes from '@/assets/nodes/nodeTypes.json';

// class info exactly like WorkFlow's designClassInfo: every implemented
// classname is known; port checks run later against live instances
const classInfo: Record<string, object> = Object.fromEntries(
  Object.keys(nodeTypes as Record<string, unknown>).map((k) => [k, {}]),
);

// every story/design JSON below public/assets/stories must be importable:
// the StoryPage cards link some of them directly ("Start story" fetches and
// initFlow validates), stray legacy files on disk refused would be dead weight
const storyDir = join(__dirname, '..', 'public', 'assets', 'stories');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : p;
  });
}

const storyFiles = walk(storyDir).filter((f) => f.endsWith('.json'));

// options render straight from the stored records (import sets
// instance.config = stored, WorkFlow.vue): every option needs its label,
// selects need their option list + current — stripping them (to bare
// {id, current}) breaks the config dialogs ("no valid config labels")
function checkOptions(options: unknown, where: string): void {
  if (!Array.isArray(options)) return;
  for (const opt of options) {
    const o = opt as Record<string, unknown>;
    expect(o.id, `${where}: option id`).toBeTruthy();
    expect(o.label, `${where}: option ${String(o.id)} label`).toBeTruthy();
    if (o.select === true) {
      expect(
        Array.isArray(o.value),
        `${where}: select option ${String(o.id)} value list`,
      ).toBe(true);
    }
  }
}

describe('story assets are importable design documents', () => {
  it('finds story json files', () => {
    expect(storyFiles.length).toBeGreaterThan(0);
  });

  for (const file of storyFiles) {
    const rel = file.slice(storyDir.length + 1);
    it(`validates ${rel}`, () => {
      const design = JSON.parse(readFileSync(file, 'utf-8'));
      expect(design.version).toBe(DESIGN_VERSION);
      const issues = validateDesign(design, classInfo);
      const errors = issues.filter((i) => i.severity === 'error');
      expect(errors.map((e) => `[${e.section}] ${e.message}`)).toEqual([]);
      for (const node of design.nodes ?? []) {
        checkOptions(node.config?.options, `${rel} node ${node.id}`);
      }
    });
  }
});
