import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { ActivityPage } from '../src/app/features/activity';
import { Api } from '../src/app/core/api';

test('activity keeps applied filters across pages and clears them explicitly', async () => {
  const calls: any[] = [];
  const injector = createEnvironmentInjector(
    [
      {
        provide: Api,
        useValue: {
          get: async (path: string, params: any) => {
            if (path === '/currencies') return { INR: 2 };
            calls.push(params);
            return { items: [], page: params.page, total_pages: 3 };
          },
        },
      },
    ],
    null as any,
  );
  try {
    const page = runInInjectionContext(injector, () => new ActivityPage());
    await new Promise((resolve) => setTimeout(resolve, 0));
    page.filters.search = '  Dinner  ';
    page.filters.status = 'OPEN';
    await page.applyFilters();
    assert.equal(page.activeFilterCount(), 2);
    page.filters.search = 'Unsaved change';
    await page.load(2);
    assert.equal(calls.at(-1).search, 'Dinner');
    assert.equal(calls.at(-1).page, 2);
    await page.clearFilters();
    assert.equal(page.activeFilterCount(), 0);
    assert.equal(calls.at(-1).page, 1);
    assert.equal(calls.at(-1).search, '');
    assert.equal(calls.at(-1).status, '');
  } finally {
    injector.destroy();
  }
});
