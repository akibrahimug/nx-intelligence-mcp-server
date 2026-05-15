import { describe, expect, it } from 'vitest';
import { gitRef, projectName, projectPath, workspacePath } from '../../src/core/brands.js';

describe('projectName', () => {
  it('accepts standard project names', () => {
    expect(projectName('utils').ok).toBe(true);
    expect(projectName('apps/shell').ok).toBe(true);
    expect(projectName('@scope/lib').ok).toBe(true);
    expect(projectName('proj-a.b_c').ok).toBe(true);
  });

  it('rejects empty strings', () => {
    const r = projectName('');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('INVALID_INPUT');
  });

  it('rejects names with disallowed characters', () => {
    expect(projectName('has space').ok).toBe(false);
    expect(projectName('has;semi').ok).toBe(false);
    expect(projectName('quote"').ok).toBe(false);
  });
});

describe('gitRef', () => {
  it('accepts common ref formats', () => {
    expect(gitRef('HEAD').ok).toBe(true);
    expect(gitRef('HEAD~3').ok).toBe(true);
    expect(gitRef('main').ok).toBe(true);
    expect(gitRef('feat/foo').ok).toBe(true);
    expect(gitRef('v1.2.3').ok).toBe(true);
    expect(gitRef('abc1234').ok).toBe(true);
  });

  it('rejects empty', () => {
    expect(gitRef('').ok).toBe(false);
  });

  it('rejects refs with whitespace or shell metas', () => {
    expect(gitRef('main; rm -rf /').ok).toBe(false);
    expect(gitRef('main `evil`').ok).toBe(false);
    expect(gitRef('with space').ok).toBe(false);
  });
});

describe('projectPath', () => {
  it('accepts non-empty paths', () => {
    expect(projectPath('libs/utils').ok).toBe(true);
    expect(projectPath('apps/shell/src').ok).toBe(true);
  });

  it('rejects empty', () => {
    expect(projectPath('').ok).toBe(false);
  });
});

describe('workspacePath', () => {
  it('rejects relative paths', () => {
    const r = workspacePath('./fixtures/clean');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('INVALID_INPUT');
  });

  it('rejects non-existent absolute paths', () => {
    const r = workspacePath('/this/path/should/not/exist/anywhere');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('WORKSPACE_NOT_FOUND');
  });

  it('accepts an existing absolute directory', () => {
    const r = workspacePath('/tmp');
    expect(r.ok).toBe(true);
  });
});
