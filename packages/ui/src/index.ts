/**
 * @dridha/ui: placeholder release.
 *
 * This version only reserves the package name. It deliberately exports no
 * framework APIs: Dridha's public API is frozen from v1.0, so nothing is
 * exported until it has been designed and reviewed.
 */

/** Version of this placeholder build. Kept in sync with package.json by a unit test. */
export const VERSION: string = '0.0.2';

/** True while this package is a name-reservation placeholder. */
export const PLACEHOLDER = true;

export interface PlaceholderInfo {
  readonly name: '@dridha/ui';
  readonly version: string;
  readonly placeholder: boolean;
  readonly message: string;
}

/** Describes this release, so a consumer who installs it learns it isn't usable yet. */
export function info(): PlaceholderInfo {
  return Object.freeze({
    name: '@dridha/ui',
    version: VERSION,
    placeholder: PLACEHOLDER,
    message:
      'Dridha is not released yet. This package only reserves the name; it contains no framework code.',
  });
}
