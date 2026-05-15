import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { WorkspacePath } from './brands.js';
import { err, ok, type Result, type ToolError, toolError } from './result.js';

export type DepConstraint = {
  readonly sourceTag?: string;
  readonly allSourceTags?: readonly string[];
  readonly onlyDependOnLibsWithTags?: readonly string[];
  readonly notDependOnLibsWithTags?: readonly string[];
  readonly bannedExternalImports?: readonly string[];
};

export type EnforceModuleBoundariesConfig = {
  readonly depConstraints: readonly DepConstraint[];
  readonly configFile: string;
};

const LEGACY_FILES = ['.eslintrc.json'] as const;
const FLAT_FILES = [
  'eslint.config.js',
  'eslint.config.mjs',
  'eslint.config.cjs',
  'eslint.config.ts',
  'eslint.config.mts',
] as const;
const LEGACY_UNSUPPORTED = [
  '.eslintrc.js',
  '.eslintrc.cjs',
  '.eslintrc.yml',
  '.eslintrc.yaml',
] as const;

type LegacyRule =
  | [unknown, { depConstraints?: DepConstraint[] }]
  | { depConstraints?: DepConstraint[] };

type LegacyConfig = {
  rules?: Record<string, LegacyRule>;
  overrides?: Array<{ rules?: Record<string, LegacyRule> }>;
};

function extractFromRules(rules: Record<string, LegacyRule> | undefined): DepConstraint[] | null {
  if (!rules) return null;
  const entry =
    rules['@nx/enforce-module-boundaries'] ?? rules['@nrwl/nx/enforce-module-boundaries'];
  if (!entry) return null;
  // Eslint rule format: [severity, options] OR just options object
  const options = Array.isArray(entry) ? entry[1] : entry;
  if (options && typeof options === 'object' && Array.isArray(options.depConstraints)) {
    return options.depConstraints;
  }
  return null;
}

export function readEnforceModuleBoundariesConfig(
  workspaceRoot: WorkspacePath,
): Result<EnforceModuleBoundariesConfig, ToolError> {
  for (const flat of FLAT_FILES) {
    if (existsSync(join(workspaceRoot, flat))) {
      return err(
        toolError(
          'NOT_IMPLEMENTED',
          `ESLint flat config (${flat}) is not yet supported by nx-intelligence-mcp. Parsing JS-based configs requires executing the file. Track support at https://github.com/akibrahimug/nx-intelligence-mcp-server/issues`,
          { configFile: flat },
        ),
      );
    }
  }

  for (const unsupported of LEGACY_UNSUPPORTED) {
    if (existsSync(join(workspaceRoot, unsupported))) {
      return err(
        toolError(
          'NOT_IMPLEMENTED',
          `Non-JSON legacy ESLint config (${unsupported}) is not yet supported. Convert to .eslintrc.json or open an issue.`,
          { configFile: unsupported },
        ),
      );
    }
  }

  for (const legacy of LEGACY_FILES) {
    const path = join(workspaceRoot, legacy);
    if (!existsSync(path)) continue;
    let parsed: LegacyConfig;
    try {
      parsed = JSON.parse(readFileSync(path, 'utf8')) as LegacyConfig;
    } catch (e) {
      return err(
        toolError('INTERNAL', `failed to parse ${legacy}`, {
          cause: String(e),
          configFile: legacy,
        }),
      );
    }

    const fromRoot = extractFromRules(parsed.rules);
    if (fromRoot) return ok({ depConstraints: fromRoot, configFile: legacy });

    for (const override of parsed.overrides ?? []) {
      const fromOverride = extractFromRules(override.rules);
      if (fromOverride) return ok({ depConstraints: fromOverride, configFile: legacy });
    }

    return err(
      toolError(
        'INTERNAL',
        `${legacy} found but no @nx/enforce-module-boundaries rule configured`,
        { configFile: legacy },
      ),
    );
  }

  return err(
    toolError(
      'INTERNAL',
      'No ESLint config found at workspace root. Expected .eslintrc.json or eslint.config.{js,mjs,cjs,ts,mts}.',
    ),
  );
}
