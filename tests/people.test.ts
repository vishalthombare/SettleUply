import { Confirmation } from '../src/app/shared/confirmation';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { PeoplePage } from '../src/app/features/people';
import { Api } from '../src/app/core/api';

test('favourites send a dedicated owner-scoped update and reload filtered first page', async () => {
  const requests: any[] = [];
  const injector = createEnvironmentInjector(
    [
      Confirmation,
      {
        provide: Api,
        useValue: {
          get: async (path: string, params: any) => {
            requests.push(['GET', path, params]);
            return { items: [], total: 0 };
          },
          send: async (...args: any[]) => {
            requests.push(args);
            return {};
          },
        },
      },
    ],
    null as any,
  );
  try {
    const page = runInInjectionContext(injector, () => new PeoplePage());
    await new Promise((resolve) => setTimeout(resolve, 0));
    page.favouritesOnly = true;
    await page.toggleFavourite({ id: 7, name: 'Bob', is_favourite: false } as any);
    assert.deepEqual(requests[1], ['PATCH', '/contacts/7/favourite', { is_favourite: true }]);
    assert.equal(requests[2][2].favourites_only, true);
    assert.equal(requests[2][2].page, 1);
    assert.equal(
      page.registrationLabel({ registration_status: 'registered' } as any),
      'On SettleUply',
    );
    assert.equal(
      page.registrationLabel({ registration_status: 'email_required' } as any),
      'Add email to check',
    );
    assert.deepEqual(page.acting(), []);
  } finally {
    injector.destroy();
  }
});

test('invitation waits for explicit confirmation and cancel sends no email', async () => {
  const sent: unknown[][] = [];
  const confirmation = new Confirmation();
  const injector = createEnvironmentInjector(
    [
      { provide: Confirmation, useValue: confirmation },
      {
        provide: Api,
        useValue: {
          get: async () => ({ items: [], total: 0 }),
          send: async (...args: unknown[]) => {
            sent.push(args);
          },
        },
      },
    ],
    null as any,
  );
  try {
    const page = runInInjectionContext(injector, () => new PeoplePage());
    const person = { id: 7, name: 'Test', email: 'test@example.com' } as any;
    const canceled = page.invite(person);
    assert.equal(sent.length, 0);
    assert.match(confirmation.pending()!.message, /test@example.com/);
    confirmation.finish(false);
    await canceled;
    assert.equal(sent.length, 0);
    const accepted = page.invite(person);
    const duplicate = page.invite(person);
    confirmation.finish(true);
    await Promise.all([accepted, duplicate]);
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0], ['POST', '/contacts/7/invite', {}]);
    assert.equal(confirmation.pending(), null);
  } finally {
    injector.destroy();
  }
});
