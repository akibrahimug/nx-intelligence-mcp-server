import { existsSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { err, ok, type Result, toolError } from './result.js';

declare const ProjectNameBrand: unique symbol;
declare const ProjectPathBrand: unique symbol;
declare const GitRefBrand: unique symbol;
declare const WorkspacePathBrand: unique symbol;

export type ProjectName = string & { readonly [ProjectNameBrand]: true };
export type ProjectPath = string & { readonly [ProjectPathBrand]: true };
export type GitRef = string & { readonly [GitRefBrand]: true };
export type WorkspacePath = string & { readonly [WorkspacePathBrand]: true };

const PROJECT_NAME_RE = /^[a-zA-Z0-9_@./-]+$/;
const GIT_REF_RE = /^[A-Za-z0-9._/~^@{}-]+$/;

export const projectName = (raw: string): Result<ProjectName, ReturnType<typeof toolError>> => {
  if (raw.length === 0) {
    return err(toolError('INVALID_INPUT', 'project name must be non-empty'));
  }
  if (!PROJECT_NAME_RE.test(raw)) {
    return err(toolError('INVALID_INPUT', `invalid project name: ${raw}`));
  }
  return ok(raw as ProjectName);
};

export const projectPath = (raw: string): Result<ProjectPath, ReturnType<typeof toolError>> => {
  if (raw.length === 0) {
    return err(toolError('INVALID_INPUT', 'project path must be non-empty'));
  }
  return ok(raw as ProjectPath);
};

export const gitRef = (raw: string): Result<GitRef, ReturnType<typeof toolError>> => {
  if (raw.length === 0) {
    return err(toolError('INVALID_INPUT', 'git ref must be non-empty'));
  }
  if (!GIT_REF_RE.test(raw)) {
    return err(toolError('INVALID_INPUT', `invalid git ref: ${raw}`));
  }
  return ok(raw as GitRef);
};

export const workspacePath = (raw: string): Result<WorkspacePath, ReturnType<typeof toolError>> => {
  if (!isAbsolute(raw)) {
    return err(toolError('INVALID_INPUT', `workspace path must be absolute: ${raw}`));
  }
  if (!existsSync(raw) || !statSync(raw).isDirectory()) {
    return err(toolError('WORKSPACE_NOT_FOUND', `workspace not found: ${raw}`));
  }
  return ok(raw as WorkspacePath);
};
