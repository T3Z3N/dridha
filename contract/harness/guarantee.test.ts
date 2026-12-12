import { describe, expect, it } from 'vitest';
import { guarantee, isGuaranteeId } from './guarantee.ts';

describe('guarantee ids', () => {
  it.each(['ui.state#B1', 'ui#B12', 'router.link-to#B3', 'ui.component.input#B9'])('accepts %s', (id) => {
    expect(isGuaranteeId(id)).toBe(true);
  });

  it.each(['ui.state', 'ui.state#B0', 'ui.state#b1', 'UI.state#B1', 'ui..state#B1', '.ui#B1', 'ui.state#B01', '#B1', 'ui.state#B1 '])(
    'rejects %j',
    (id) => {
      expect(isGuaranteeId(id)).toBe(false);
    },
  );

  it('guarantee() throws on a malformed id before registering a test', () => {
    expect(() => guarantee('ui.state#B0' as never, 'x', () => {})).toThrow(/Malformed guarantee id/);
  });
});

describe('guarantee()', () => {
  guarantee('harness.example#B1', 'registers a normal test whose name carries the id', ({ task }) => {
    expect(task.name).toBe('[harness.example#B1] registers a normal test whose name carries the id');
  });
});
