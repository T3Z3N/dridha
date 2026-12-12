# Behaviour contract tests

One `*.spec.ts` file per behaviour spec in `spec/behaviour/`, at the same path: `spec/behaviour/ui/state.md` is tested by `contract/behaviour/ui/state.spec.ts`.

Each test names the guarantee it covers:

```ts
import { guarantee } from '../../harness/index.ts';

guarantee('ui.state#B1', 'a write is visible to the next read', () => {
  // ...
});
```

The folder is empty until Phase 1 adds the first public API.
