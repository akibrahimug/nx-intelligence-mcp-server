export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });

export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

export type ToolErrorCode =
  | 'INVALID_INPUT'
  | 'WORKSPACE_NOT_FOUND'
  | 'NX_NOT_AVAILABLE'
  | 'GIT_ERROR'
  | 'NOT_IMPLEMENTED'
  | 'INTERNAL';

export type ToolError = {
  code: ToolErrorCode;
  message: string;
  details?: Readonly<Record<string, unknown>>;
};

export const toolError = (
  code: ToolErrorCode,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): ToolError => (details === undefined ? { code, message } : { code, message, details });
