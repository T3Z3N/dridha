import { it, type TestFunction } from 'vitest';

/**
 * A guarantee reference: `<spec id>#B<n>`, for example `ui.state#B1`.
 * The spec id is the spec's path under `spec/behaviour/` with `/` replaced by `.`.
 */
export type GuaranteeId = `${string}#B${number}`;

const GUARANTEE_RE = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*#B[1-9]\d*$/;

/** True when `id` is a well-formed guarantee reference. */
export function isGuaranteeId(id: string): id is GuaranteeId {
  return GUARANTEE_RE.test(id);
}

/**
 * Declare a contract test for one numbered guarantee of a behaviour spec.
 * `scripts/check-contract.mjs` reads these calls to check that every guarantee is tested
 * and that every reference points at a real guarantee. The id must be a string literal.
 */
export function guarantee(id: GuaranteeId, title: string, fn: TestFunction): void {
  if (!isGuaranteeId(id)) throw new Error(`Malformed guarantee id ${JSON.stringify(id)}: expected "<spec id>#B<n>", e.g. "ui.state#B1"`);
  it(`[${id}] ${title}`, fn);
}
