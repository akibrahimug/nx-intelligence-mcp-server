import { describe, expect, it } from 'vitest';
import { matchOwners, parseCodeownersContent } from '../../src/core/codeowners.js';

describe('parseCodeownersContent', () => {
  it('skips blank lines and full-line comments', () => {
    const rules = parseCodeownersContent(`
# this is a comment
*       @everyone

# another
/libs/  @platform
`);
    expect(rules).toHaveLength(2);
    expect(rules[0]?.pattern).toBe('*');
    expect(rules[1]?.pattern).toBe('/libs/');
  });

  it('strips trailing comments', () => {
    const rules = parseCodeownersContent('*.md @docs # docs team owns markdown');
    expect(rules[0]?.pattern).toBe('*.md');
    expect(rules[0]?.owners).toEqual(['@docs']);
  });

  it('captures multiple owners', () => {
    const rules = parseCodeownersContent('/libs/ui @alice @org/frontend bob@example.com');
    expect(rules[0]?.owners).toEqual(['@alice', '@org/frontend', 'bob@example.com']);
  });

  it('captures line numbers (1-indexed, including blanks)', () => {
    const rules = parseCodeownersContent(`
# line 2
*  @everyone
`);
    expect(rules[0]?.lineNumber).toBe(3);
  });
});

describe('matchOwners — pattern semantics', () => {
  function rules(...lines: string[]) {
    return parseCodeownersContent(lines.join('\n'));
  }

  it('returns [] when nothing matches', () => {
    const r = rules('/apps/ @apps');
    expect(matchOwners('libs/utils/src/index.ts', r).owners).toEqual([]);
  });

  it('matches a literal anchored path', () => {
    const r = rules('/README.md @docs');
    expect(matchOwners('README.md', r).owners).toEqual(['@docs']);
  });

  it('matches a glob extension', () => {
    const r = rules('*.md @docs');
    expect(matchOwners('libs/utils/README.md', r).owners).toEqual(['@docs']);
    expect(matchOwners('libs/utils/src/index.ts', r).owners).toEqual([]);
  });

  it('matches a directory prefix (trailing slash)', () => {
    const r = rules('/libs/ui/ @ui-team');
    expect(matchOwners('libs/ui/src/index.ts', r).owners).toEqual(['@ui-team']);
    expect(matchOwners('libs/utils/src/index.ts', r).owners).toEqual([]);
  });

  it('matches anywhere when not anchored', () => {
    const r = rules('node_modules/ @nobody');
    expect(matchOwners('libs/ui/node_modules/foo.js', r).owners).toEqual(['@nobody']);
  });

  it('last match wins', () => {
    const r = rules(
      '*               @everyone',
      '/libs/utils/    @utils-team',
      '/libs/utils/legacy/  @legacy-team',
    );
    expect(matchOwners('libs/utils/src/index.ts', r).owners).toEqual(['@utils-team']);
    expect(matchOwners('libs/utils/legacy/old.ts', r).owners).toEqual(['@legacy-team']);
    expect(matchOwners('apps/shell/main.ts', r).owners).toEqual(['@everyone']);
  });

  it('** matches across directory boundaries', () => {
    const r = rules('/libs/**/test/ @qa');
    expect(matchOwners('libs/ui/test/foo.spec.ts', r).owners).toEqual(['@qa']);
    expect(matchOwners('libs/utils/deep/nested/test/foo.spec.ts', r).owners).toEqual(['@qa']);
  });

  it('reports the matched rule with line number', () => {
    const r = rules('# header', '*.md @docs');
    const result = matchOwners('README.md', r);
    expect(result.matchedRule?.lineNumber).toBe(2);
    expect(result.matchedRule?.pattern).toBe('*.md');
  });
});
