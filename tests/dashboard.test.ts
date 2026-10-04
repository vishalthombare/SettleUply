import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnvironmentInjector, runInInjectionContext, signal } from '@angular/core';
import { DashboardPage } from '../src/app/features/dashboard';
import { Api } from '../src/app/core/api';
import { Auth } from '../src/app/core/auth';

for (const section of [
  'recent_activity',
  'horizon',
  'people_balances',
  'group_activity',
  'recent_settlements',
] as const) {
  test(`${section} independently fetches, retains data on error, and retries`, async () => {
    const calls: any[] = [];
    const initial: any = { net_balances: { INR: '100' }, pagination: {} };
    for (const key of [
      'recent_activity',
      'horizon',
      'people_balances',
      'group_activity',
      'recent_settlements',
    ]) {
      initial[key] = [{ id: 1 }];
      initial.pagination[key] = { page: 1, page_size: 5, total: 7, total_pages: 2 };
    }
    let fail = true;
    const injector = createEnvironmentInjector(
      [
        { provide: Auth, useValue: { user: signal({ name: 'Alice' }) } },
        {
          provide: Api,
          useValue: {
            get: async (path: string, params: any) => {
              calls.push([path, params]);
              if (path === '/dashboard') return initial;
              if (fail) throw new Error('Unavailable');
              return {
                items: [{ id: 6 }, { id: 7 }],
                page: 2,
                page_size: 5,
                total: 7,
                total_pages: 2,
              };
            },
          },
        },
      ],
      null as any,
    );
    try {
      const dashboard = runInInjectionContext(injector, () => new DashboardPage());
      await new Promise((resolve) => setTimeout(resolve, 0));
      const pending = dashboard.changePage(section, 2);
      await dashboard.changePage(section, 2);
      await pending;
      assert.equal(calls.length, 2, 'duplicate request blocked');
      assert.equal(dashboard.data(), initial, 'failed page keeps visible records');
      assert.ok(dashboard.listErrors()[section]);
      fail = false;
      await dashboard.changePage(section, dashboard.requestedPages[section]!);
      assert.deepEqual(calls[2], [`/dashboard/lists/${section}`, { page: 2 }]);
      assert.equal(dashboard.data()!.pagination[section].page, 2);
      assert.deepEqual(dashboard.data()![section], [{ id: 6 }, { id: 7 }]);
      assert.equal(dashboard.data()!.net_balances, initial.net_balances);
      for (const key of Object.keys(initial.pagination))
        if (key !== section) assert.equal((dashboard.data() as any)[key], initial[key]);
      assert.equal(dashboard.listErrors()[section], '');
      assert.equal(dashboard.busy()[section], false);
    } finally {
      injector.destroy();
    }
  });
}
