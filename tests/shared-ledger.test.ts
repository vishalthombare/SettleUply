import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { HttpBackend, HttpErrorResponse, HttpRequest, HttpResponse } from '@angular/common/http';
import { of } from 'rxjs';
import { routes } from '../src/app/app.routes';
import { SharedLedgerApi } from '../src/app/core/shared-ledger';
import { SharedLedgerPage } from '../src/app/features/shared-ledger';
import { ContactReminderComponent } from '../src/app/shared/contact-reminder';
import { Api, Toast } from '../src/app/core/api';

const statement = {
  sender_name: 'Alice',
  recipient_name: 'Friend',
  payables: { INR: '2000.00' },
  receivables: {},
  history: { items: [], page: 1, page_size: 20, total: 0, total_pages: 0 },
};
async function setup(overrides: Record<string, any> = {}) {
  const calls = { request: 0, verify: 0, pages: [] as number[], cleared: 0 };
  const api = {
    info: async () => ({ valid: true, recipient: 'fr***@example.com', expires_at: '2099-01-01' }),
    request: async () => {
      calls.request++;
      return { resend_after: 60, expires_in: 600 };
    },
    verify: async () => {
      calls.verify++;
      return new Date(Date.now() + 1800000).toISOString();
    },
    ledger: async (page: number) => {
      calls.pages.push(page);
      return { ...statement, history: { ...statement.history, page } };
    },
    clear: () => {
      calls.cleared++;
    },
    ...overrides,
  };
  const injector = createEnvironmentInjector(
    [
      { provide: SharedLedgerApi, useValue: api },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: { get: () => 'a'.repeat(64) } } },
      },
    ],
    null as any,
  );
  const page = runInInjectionContext(injector, () => new SharedLedgerPage());
  await Promise.resolve();
  await Promise.resolve();
  return {
    page,
    calls,
    api,
    close: () => {
      page.ngOnDestroy();
      injector.destroy();
    },
  };
}

test('share route is outside normal guarded application shell', () => {
  const route = routes.find((r) => r.path === 'share/:token')!;
  assert.ok(route?.loadComponent);
  assert.equal(route.canActivate, undefined);
});

test('public page only requests masked info until OTP succeeds; pagination stays read-only', async () => {
  const { page, calls, close } = await setup();
  try {
    assert.equal(page.info()?.recipient, 'fr***@example.com');
    assert.equal(page.statement(), null);
    assert.equal(calls.pages.length, 0);
    await page.verify();
    assert.equal(calls.verify, 0);
    await page.requestCode();
    await page.requestCode();
    assert.equal(calls.request, 1);
    page.otp = '123456';
    await page.verify();
    assert.equal(page.verified(), true);
    assert.equal(page.statement()?.payables.INR, '2000.00');
    await page.loadLedger(2);
    assert.deepEqual(calls.pages, [1, 2]);
    page.endSession();
    assert.equal(page.statement(), null);
    assert.equal(page.verified(), false);
  } finally {
    close();
  }
});

test('resend countdown unlocks after 60 seconds and session expiry clears history', async (context) => {
  context.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: 1000 });
  const { page, close } = await setup();
  try {
    await page.requestCode();
    context.mock.timers.tick(59000);
    assert.equal(page.cooldown(), 1);
    context.mock.timers.tick(1000);
    assert.equal(page.cooldown(), 0);
    page.otp = '123456';
    await page.verify();
    context.mock.timers.tick(1800000);
    assert.equal(page.verified(), false);
    assert.equal(page.statement(), null);
    assert.match(page.error(), /expired/);
  } finally {
    close();
  }
});

for (const status of [404, 410])
  test(`unavailable link ${status} blocks OTP and ledger`, async () => {
    const { page, calls, close } = await setup({
      info: async () => {
        throw new HttpErrorResponse({ status, error: { message: 'Link unavailable' } });
      },
    });
    try {
      assert.equal(page.blocked(), true);
      await page.requestCode();
      assert.equal(calls.request, 0);
      assert.equal(page.statement(), null);
    } finally {
      close();
    }
  });

test('invalid OTP keeps verification screen; revocation clears previously loaded history', async () => {
  const { page, api, close } = await setup({
    verify: async () => {
      throw new HttpErrorResponse({ status: 400, error: { message: 'Incorrect code' } });
    },
  });
  try {
    await page.requestCode();
    page.otp = '123456';
    await page.verify();
    assert.equal(page.verified(), false);
    assert.match(page.error(), /Incorrect/);
    api.verify = async () => new Date(Date.now() + 60000).toISOString();
    await page.verify();
    api.ledger = async () => {
      throw new HttpErrorResponse({ status: 410, error: { message: 'Revoked' } });
    };
    await page.loadLedger(2);
    assert.equal(page.blocked(), true);
    assert.equal(page.statement(), null);
  } finally {
    close();
  }
});

test('late ledger response cannot restore history after closing statement', async () => {
  let resolve!: (value: any) => void;
  const { page, api, close } = await setup();
  try {
    page.otp = '123456';
    await page.verify();
    api.ledger = () =>
      new Promise((done) => {
        resolve = done;
      });
    const pending = page.loadLedger(2);
    page.endSession();
    resolve(statement);
    await pending;
    assert.equal(page.statement(), null);
  } finally {
    close();
  }
});

test('public API uses its own bearer only for ledger, no cookies or normal auth client', async () => {
  const requests: HttpRequest<any>[] = [];
  const injector = createEnvironmentInjector(
    [
      SharedLedgerApi,
      {
        provide: HttpBackend,
        useValue: {
          handle: (request: HttpRequest<any>) => {
            requests.push(request);
            const data = request.url.endsWith('/verify-otp')
              ? { access_token: 'read-only', expires_at: '2099-01-01' }
              : statement;
            return of(new HttpResponse({ status: 200, body: { data } }));
          },
        },
      },
    ],
    null as any,
  );
  try {
    const api = injector.get(SharedLedgerApi);
    await api.info('raw-share');
    await api.verify('raw-share', '123456');
    await api.ledger(1);
    assert.equal(requests[0].headers.has('Authorization'), false);
    assert.equal(requests[1].headers.has('Authorization'), false);
    assert.equal(requests[2].headers.get('Authorization'), 'Bearer read-only');
    assert.equal(
      requests.every((r) => !r.withCredentials),
      true,
    );
    assert.equal(
      requests.every((r) => !r.url.includes('raw-share')),
      true,
    );
    api.clear();
  } finally {
    injector.destroy();
  }
});

test('owner cannot send without email or preview; sends only after confirmation', async () => {
  const sends: string[] = [];
  const injector = createEnvironmentInjector(
    [
      {
        provide: Api,
        useValue: {
          get: async (url: string) =>
            url.endsWith('/preview')
              ? { recipient: 'fr***@example.com', expires_hours: 48, statement }
              : { items: [], page: 1, total_pages: 0 },
          send: async (_method: string, url: string) => {
            sends.push(url);
            return { recipient: 'fr***@example.com' };
          },
        },
      },
      { provide: Toast, useValue: { show: () => {} } },
    ],
    null as any,
  );
  try {
    const component = runInInjectionContext(injector, () => new ContactReminderComponent());
    let contact = { id: 7, email: null as string | null, is_active: true };
    component.contact = (() => contact) as any;
    await component.openPreview();
    await component.send();
    assert.equal(sends.length, 0);
    contact.email = 'friend@example.com';
    await component.openPreview();
    assert.equal(sends.length, 0);
    assert.equal(component.preview()?.recipient, 'fr***@example.com');
    await component.send();
    assert.deepEqual(sends, ['/contacts/7/reminders/send']);
  } finally {
    injector.destroy();
  }
});
