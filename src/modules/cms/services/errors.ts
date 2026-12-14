/**
 * The one error type of the CMS backend (spec §2). `message` is always a plain
 * sentence that is safe to show an editor; `code` is a stable snake_case id the
 * UI can branch on; `extra` carries structured data (blocking/warnings lists,
 * current_version, impact, needsConfirmation, …).
 */
export class SeoError extends Error {
  readonly status: number;
  readonly code: string;
  readonly extra: Record<string, unknown>;

  constructor(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.name = "SeoError";
    this.status = status;
    this.code = code;
    this.extra = extra;
  }

  toJSON() {
    return { error: this.code, message: this.message, ...this.extra };
  }
}

export const isSeoError = (e: unknown): e is SeoError => e instanceof SeoError;

// Frequently used errors, worded as the spec requires.
export const errors = {
  notFound: (what = "item") => new SeoError(404, "not_found", `That ${what} does not exist.`),
  validation: (message: string, extra: Record<string, unknown> = {}) => new SeoError(422, "validation_error", message, extra),
  conflict: (message: string, extra: Record<string, unknown> = {}) => new SeoError(409, "conflict", message, extra),
  forbidden: (permission: string) =>
    new SeoError(403, "forbidden", `Permission '${permission}' is required for this action.`),
};
