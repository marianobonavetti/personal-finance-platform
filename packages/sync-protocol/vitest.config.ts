import { defineProject } from 'vitest/config';

export default defineProject({
  test: { name: 'sync-protocol', include: ['test/**/*.test.ts'] },
});
