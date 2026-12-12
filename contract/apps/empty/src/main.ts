// Golden app "empty". Frozen: never edit this file. Add a new golden app instead.
//
// Dridha has no public API yet, so this app imports nothing from it. It exists so that the
// golden-app pipeline (both contract modes, the lock, CI) runs from Phase 0.
export const app = Object.freeze({ name: 'empty' });

export function describeApp(): string {
  return `golden app ${app.name}`;
}
