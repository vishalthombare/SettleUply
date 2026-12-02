import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Api, Toast } from '../src/app/core/api';
import { Preferences } from '../src/app/core/preferences';
import { TransactionDraft } from '../src/app/core/transaction-draft';
import { TransactionForm } from '../src/app/features/transactions';

test('purpose, raw amount payload, and Add person draft survive the round trip', async () => {
  const query = new Map([['type', 'MONEY_LENT']]);
  const requests: any[] = [];
  const draft = new TransactionDraft();
  const injector = createEnvironmentInjector(
    [
      FormBuilder,
      { provide: TransactionDraft, useValue: draft },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            paramMap: { get: () => null },
            queryParamMap: { get: (key: string) => query.get(key) || null },
          },
        },
      },
      {
        provide: Api,
        useValue: {
          all: async (path: string) => (path === '/categories' ? [{ id: 8, name: 'Rent' }] : []),
          get: async (path: string) =>
            path === '/currencies'
              ? { INR: 2 }
              : {
                  default_currency: 'INR',
                  email_transaction_notifications: false,
                  sms_transaction_notifications: false,
                },
          send: async (_method: string, _path: string, body: any) => {
            requests.push(body);
            return { id: 42 };
          },
        },
      },
      { provide: Router, useValue: { navigate: async () => true } },
      { provide: Toast, useValue: { show: () => {} } },
      { provide: Preferences, useValue: { currency: () => 'INR', today: () => '2026-09-28' } },
    ],
    null as any,
  );
  try {
    const form = runInInjectionContext(injector, () => new TransactionForm());
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.ok(form.purposes().includes('Short-term help'));
    form.choosePurpose('Rent support');
    assert.equal(form.form.controls.category_id.value, 8);
    form.choosePurpose('Other');
    assert.equal(form.form.controls.purpose.value, '');
    assert.equal(form.form.invalid, true);
    form.form.patchValue({ purpose: 'Custom friend help', amount: '100000.50' });
    assert.equal(form.formattedAmount(), '1,00,000.50');
    await form.addPerson();
    query.set('resume', 'true');
    query.set('contact', '9');
    const resumed = runInInjectionContext(injector, () => new TransactionForm());
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(resumed.form.controls.amount.value, '100000.50');
    assert.equal(resumed.form.controls.purpose.value, 'Custom friend help');
    assert.equal(resumed.purposeChoice, 'Other');
    assert.equal(resumed.form.controls.contact_id.value, 9);
    assert.equal(draft.value, null);
    await resumed.save();
    assert.equal(requests[0].amount, '100000.50');
    assert.equal(requests[0].purpose, 'Custom friend help');
  } finally {
    injector.destroy();
  }
});

test('editing stored amounts drops padding while preserving decimal precision in PATCH', async () => {
  let storedAmount = '50000.0000';
  const requests: unknown[][] = [];
  const injector = createEnvironmentInjector(
    [
      FormBuilder,
      { provide: TransactionDraft, useValue: new TransactionDraft() },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { paramMap: { get: () => '42' }, queryParamMap: { get: () => null } },
        },
      },
      {
        provide: Api,
        useValue: {
          all: async () => [],
          get: async (path: string) => {
            if (path === '/currencies') return { INR: 2 };
            if (path === '/settings') return { default_currency: 'INR' };
            return {
              id: 42,
              transaction_type: 'MONEY_LENT',
              contact_id: 9,
              currency: 'INR',
              purpose: 'Personal loan',
              amount: storedAmount,
              transaction_date: '2026-11-22',
              due_date: null,
            };
          },
          send: async (...args: unknown[]) => {
            requests.push(args);
            return { id: 42 };
          },
        },
      },
      { provide: Router, useValue: { navigate: async () => true } },
      { provide: Toast, useValue: { show: () => {} } },
      { provide: Preferences, useValue: { currency: () => 'INR', today: () => '2026-12-02' } },
    ],
    null as any,
  );
  try {
    const form = runInInjectionContext(injector, () => new TransactionForm());
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(form.formattedAmount(), '50,000');
    assert.equal(form.purposeChoice, 'Personal loan');

    storedAmount = '50000.1250';
    await form.load();
    assert.equal(form.formattedAmount(), '50,000.125');

    const input = { value: '50,000.1234', selectionStart: 11, setSelectionRange() {} };
    form.enterAmount({ target: input } as unknown as Event);
    form.form.controls.due_date.setValue('2026-11-21');
    assert.equal(form.invalidDueDate(), true);
    await form.save();
    assert.equal(requests.length, 0);

    form.form.controls.due_date.setValue('');
    await form.save();
    const [method, path, body] = requests[0];
    assert.equal(method, 'PATCH');
    assert.equal(path, '/transactions/42');
    assert.equal((body as { amount: string }).amount, '50000.1234');
  } finally {
    injector.destroy();
  }
});
