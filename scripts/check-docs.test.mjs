import { describe, expect, it } from 'vitest';
import { HEADINGS, checkDocs, checkFeatureDoc, indexRows, relativeLinks } from './check-docs.mjs';

const doc = (status = 'Built', headings = HEADINGS, extra = '') =>
  [
    `# Thing`,
    '',
    `Status: ${status}. PRD: x. Related: y.`,
    '',
    ...headings.map((h) => `## ${h}\n\nText.\n`),
    extra,
  ].join('\n');

const arch = (rows) =>
  [
    '# Architecture',
    '',
    '## Feature docs',
    '',
    '| Feature | Doc | Status |',
    '| --- | --- | --- |',
    ...rows,
  ].join('\n');

describe('relativeLinks', () => {
  it('keeps relative file links and drops anchors, http and code samples', () => {
    const text = [
      '[a](../x.md) [b](y.md#part) [c](https://example.com/z.md) [d](#top)',
      '`[e](inline.md)`',
      '```',
      '[f](fenced.md)',
      '```',
    ].join('\n');
    expect(relativeLinks(text)).toEqual(['../x.md', 'y.md']);
  });
});

describe('checkFeatureDoc', () => {
  it('accepts a doc with the template headings and a status', () => {
    expect(checkFeatureDoc('f.md', doc('Partial'))).toEqual({ problems: [], status: 'Partial' });
  });

  it('reports a missing heading and a wrong order', () => {
    const missing = checkFeatureDoc(
      'f.md',
      doc(
        'Built',
        HEADINGS.filter((h) => h !== 'Tests'),
      ),
    );
    expect(missing.problems.join()).toContain('missing: Tests');
    const swapped = checkFeatureDoc('f.md', doc('Built', [...HEADINGS].reverse()));
    expect(swapped.problems.join()).toContain('wrong order');
  });

  it('reports a bad or missing status', () => {
    expect(checkFeatureDoc('f.md', doc('Maybe')).problems.join()).toContain(
      'Status line must start',
    );
    const none = doc().replace(/^Status:.*$/m, '');
    expect(checkFeatureDoc('f.md', none).problems.join()).toContain('missing a "Status:" line');
  });

  it('ignores headings inside a fenced template', () => {
    const fenced = doc('Built', HEADINGS, '```markdown\n## Extra\n```\n');
    expect(checkFeatureDoc('f.md', fenced).problems).toEqual([]);
  });
});

describe('indexRows', () => {
  it('reads the doc and status of each table row', () => {
    const rows = indexRows(arch(['| Walls | [walls.md](features/walls.md) | Built | x |']));
    expect(rows).toEqual([{ doc: 'features/walls.md', status: 'Built' }]);
  });
});

describe('checkDocs', () => {
  const exists = (known) => (p) => known.includes(p);
  const base = {
    architecture: arch(['| Walls | [walls.md](features/walls.md) | Built | x |']),
    features: {
      'features/walls.md': doc('Built'),
      'features/README.md': '# Readme\n[walls](walls.md)',
    },
  };

  it('passes when everything is consistent', () => {
    const known = ['features/walls.md', 'features/README.md'];
    expect(checkDocs({ ...base, exists: exists(known) })).toEqual([]);
  });

  it('lists broken links', () => {
    const features = {
      ...base.features,
      'features/walls.md': doc('Built', HEADINGS, '[x](../nope.ts)'),
    };
    const out = checkDocs({
      ...base,
      features,
      exists: exists(['features/walls.md', 'features/README.md']),
    });
    expect(out).toEqual(['features/walls.md: broken link to ../nope.ts']);
  });

  it('lists docs missing from the index and rows pointing nowhere', () => {
    const features = { ...base.features, 'features/rooms.md': doc('Partial') };
    const known = ['features/walls.md', 'features/rooms.md', 'features/README.md'];
    const missingRow = checkDocs({ ...base, features, exists: exists(known) });
    expect(missingRow).toEqual(['architecture.md: index table has no row for features/rooms.md']);

    const architecture = arch([
      '| Walls | [walls.md](features/walls.md) | Built | x |',
      '| Ghost | [ghost.md](features/ghost.md) | Built | x |',
    ]);
    const ghost = checkDocs({
      ...base,
      architecture,
      exists: exists(['features/walls.md', 'features/README.md']),
    });
    expect(ghost.join()).toContain('index row points to missing features/ghost.md');
    expect(ghost.join()).toContain('broken link to features/ghost.md');
  });

  it('flags a status that differs from the doc', () => {
    const architecture = arch(['| Walls | [walls.md](features/walls.md) | Partial | x |']);
    const out = checkDocs({
      ...base,
      architecture,
      exists: exists(['features/walls.md', 'features/README.md']),
    });
    expect(out.join()).toContain(
      'index says features/walls.md is "Partial" but the doc says "Built"',
    );
  });
});
