import { Component, inject, signal, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { Dashboard, DashboardSection, DashboardPagination, Page } from '../core/models';
import { BalanceBreakdownComponent } from './balance-breakdown';
import { NetBalanceComponent } from '../shared/net-balance';
import {
  BalancesComponent,
  StateComponent,
  ActivityListComponent,
  MoneyPipe,
  LocalDatePipe,
} from '../shared/ui';

@Component({
  selector: 'app-dashboard-pager',
  standalone: true,
  template: `
    @if (error()) {
      <div class="dashboard-page-error" role="alert">
        {{ error() }}
        <button class="text-button" (click)="retry.emit()" [disabled]="busy()">Retry</button>
      </div>
    }
    @if (meta().total_pages > 1) {
      <nav class="pagination" [attr.aria-label]="label() + ' pagination'" [attr.aria-busy]="busy()">
        <button
          class="secondary"
          [disabled]="busy() || meta().page <= 1"
          (click)="change.emit(meta().page - 1)"
        >
          ← Previous
        </button>
        <span aria-live="polite">{{
          busy() ? 'Loading…' : meta().page + ' / ' + meta().total_pages
        }}</span>
        <button
          class="secondary"
          [disabled]="busy() || meta().page >= meta().total_pages"
          (click)="change.emit(meta().page + 1)"
        >
          Next →
        </button>
      </nav>
    }
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .pagination {
        padding: 12px 16px;
        gap: 8px;
        flex-wrap: wrap;
      }
      .pagination button {
        padding: 8px 12px;
        font-size: 13px;
      }
      .dashboard-page-error {
        padding: 12px 16px;
        color: var(--danger, #a6382c);
      }
    `,
  ],
})
export class DashboardPager {
  meta = input.required<DashboardPagination>();
  label = input.required<string>();
  busy = input(false);
  error = input('');
  change = output<number>();
  retry = output<void>();
}

@Component({
  standalone: true,
  host: { class: 'dashboard-page' },
  imports: [
    RouterLink,
    DashboardPager,
    BalancesComponent,
    NetBalanceComponent,
    BalanceBreakdownComponent,
    StateComponent,
    ActivityListComponent,
    MoneyPipe,
    LocalDatePipe,
  ],
  template: ` <div class="page-heading">
      <div>
        <h1>Good {{ greeting }}, {{ firstName }} <span class="wave">✳</span></h1>
        <p>A clear view. A lighter mind.</p>
      </div>
      <a class="button secondary" routerLink="/activity">View activity ↗</a>
    </div>
    @if (data(); as d) {
      <div class="balance-grid dashboard-balances">
        <div class="dashboard-balance net-breakdown">
          <app-net-balance [values]="d.net_balances" />
          <button
            type="button"
            class="balance-breakdown-trigger"
            aria-haspopup="dialog"
            aria-label="View breakdown of your net balance"
            (click)="breakdown.show('net')"
          >
            View breakdown <span aria-hidden="true">→</span>
          </button>
        </div>
        <div class="dashboard-balance">
          <app-balances label="↗  YOU’LL RECEIVE" [values]="d.receivables" tone="receivable" />
          <button
            type="button"
            class="balance-breakdown-trigger"
            aria-haspopup="dialog"
            aria-label="View breakdown of who owes you"
            (click)="breakdown.show('receivable')"
          >
            View breakdown <span aria-hidden="true">→</span>
          </button>
        </div>
        <div class="dashboard-balance">
          <app-balances label="↙  YOU OWE" [values]="d.payables" tone="payable" />
          <button
            type="button"
            class="balance-breakdown-trigger"
            aria-haspopup="dialog"
            aria-label="View breakdown of who you owe"
            (click)="breakdown.show('payable')"
          >
            View breakdown <span aria-hidden="true">→</span>
          </button>
        </div>
      </div>
      <app-balance-breakdown #breakdown />
      <nav class="quick-strip" aria-label="Quick actions">
        <a
          class="button secondary"
          routerLink="/transactions/new"
          [queryParams]="{ type: 'PERSONAL_EXPENSE' }"
        >
          <span aria-hidden="true">−</span> Record expense
        </a>
        <a class="button secondary" routerLink="/settlements/new">
          <span aria-hidden="true">✓</span> Record repayment
        </a>
        <a
          class="button secondary"
          routerLink="/transactions/new"
          [queryParams]="{ type: 'MONEY_LENT' }"
        >
          <span aria-hidden="true">↗</span> Give money
        </a>
      </nav>
      <app-balances
        class="monthly-spending"
        label="THIS MONTH SPENT"
        [values]="d.personal_expenses_this_month"
        [compact]="true"
      />
      <div class="dashboard-grid">
        <section class="panel">
          <div class="section-heading">
            <h2>Recent activity</h2>
            <a routerLink="/activity">See all →</a>
          </div>
          <app-activity-list [items]="d.recent_activity" />
          <app-dashboard-pager
            label="Recent activity"
            [meta]="d.pagination.recent_activity"
            [busy]="busy().recent_activity || false"
            [error]="listErrors().recent_activity || ''"
            (change)="changePage('recent_activity', $event)"
            (retry)="changePage('recent_activity', requestedPages['recent_activity'] || 1)"
          />
        </section>
        <section class="panel due-panel">
          <div class="section-heading">
            <h2>On the horizon</h2>
            <span class="pill">Overdue & next 7 days</span>
          </div>
          @for (t of d.horizon; track t.id) {
            <a class="due-item" [routerLink]="['/transactions', t.id]"
              ><span class="due-dot" [class.overdue]="t.status === 'OVERDUE'"></span>
              <div>
                <strong>{{ t.purpose }}</strong
                ><small [class.danger]="t.status === 'OVERDUE'"
                  >{{ t.status === 'OVERDUE' ? 'Overdue · ' : ''
                  }}{{ t.due_date | localDate }}</small
                >
              </div>
              <strong
                [class.amount-receivable]="t.transaction_type === 'MONEY_LENT'"
                [class.amount-payable]="t.transaction_type === 'MONEY_BORROWED'"
                >{{ t.outstanding_amount | money: t.currency }}</strong
              ></a
            >
          }
          @if (!d.horizon.length) {
            <app-state
              title="Nothing coming due"
              message="A little breathing room for your week."
            />
          }
          <a class="panel-link" routerLink="/reminders">Manage reminders →</a>
          <app-dashboard-pager
            label="On the horizon"
            [meta]="d.pagination.horizon"
            [busy]="busy().horizon || false"
            [error]="listErrors().horizon || ''"
            (change)="changePage('horizon', $event)"
            (retry)="changePage('horizon', requestedPages['horizon'] || 1)"
          />
        </section>
        <section class="panel">
          <div class="section-heading">
            <h2>People & balances</h2>
            <a routerLink="/people">All people →</a>
          </div>
          @for (
            person of d.people_balances;
            track person.contact_id + person.currency + person.transaction_type
          ) {
            <a class="record" [routerLink]="['/people', person.contact_id]"
              ><span class="avatar">{{ person.name.slice(0, 1) }}</span
              ><span class="record-main"
                ><strong>{{ person.name }}</strong
                ><small>{{
                  person.transaction_type === 'MONEY_LENT' ? 'You’ll receive' : 'You owe'
                }}</small></span
              ><strong
                [class.amount-receivable]="person.transaction_type === 'MONEY_LENT'"
                [class.amount-payable]="person.transaction_type === 'MONEY_BORROWED'"
                >{{ person.amount | money: person.currency }}</strong
              ></a
            >
          } @empty {
            <app-state
              title="Start with a person"
              message="Add someone to keep your shared money clear."
            />
          }
          <app-dashboard-pager
            label="People and balances"
            [meta]="d.pagination.people_balances"
            [busy]="busy().people_balances || false"
            [error]="listErrors().people_balances || ''"
            (change)="changePage('people_balances', $event)"
            (retry)="changePage('people_balances', requestedPages['people_balances'] || 1)"
          />
        </section>
        <section class="panel">
          <div class="section-heading">
            <h2>Together, in balance</h2>
            <a routerLink="/groups">Groups →</a>
          </div>
          <app-activity-list [items]="d.group_activity" />
          <div class="gentle-note">
            Shared moments.<br /><strong>Simply split.</strong
            ><a routerLink="/groups/new">Create a group ↗</a>
          </div>
          <app-dashboard-pager
            label="Group activity"
            [meta]="d.pagination.group_activity"
            [busy]="busy().group_activity || false"
            [error]="listErrors().group_activity || ''"
            (change)="changePage('group_activity', $event)"
            (retry)="changePage('group_activity', requestedPages['group_activity'] || 1)"
          />
        </section>
        <section class="panel">
          <div class="section-heading"><h2>Recent settlements</h2></div>
          <app-activity-list [items]="d.recent_settlements" />
          <app-dashboard-pager
            label="Recent settlements"
            [meta]="d.pagination.recent_settlements"
            [busy]="busy().recent_settlements || false"
            [error]="listErrors().recent_settlements || ''"
            (change)="changePage('recent_settlements', $event)"
            (retry)="changePage('recent_settlements', requestedPages['recent_settlements'] || 1)"
          />
        </section>
      </div>
    } @else {
      <app-state [loading]="loading()" [error]="error()" (retry)="load()" />
    }`,
})
export class DashboardPage {
  private api = inject(Api);
  private auth = inject(Auth);
  data = signal<Dashboard | null>(null);
  loading = signal(true);
  error = signal('');
  busy = signal<Partial<Record<DashboardSection, boolean>>>({});
  listErrors = signal<Partial<Record<DashboardSection, string>>>({});
  requestedPages: Partial<Record<DashboardSection, number>> = {};

  async changePage(section: DashboardSection, page: number) {
    if (this.busy()[section] || !this.data() || page < 1) return;
    this.requestedPages[section] = page;
    this.busy.update((value) => ({ ...value, [section]: true }));
    this.listErrors.update((value) => ({ ...value, [section]: '' }));
    try {
      let result = await this.api.get<Page<Dashboard[typeof section][number]>>(
        `/dashboard/lists/${section}`,
        { page },
      );
      // Records may have been removed since the previous page was loaded.
      if (result.page > Math.max(1, result.total_pages)) {
        result = await this.api.get(`/dashboard/lists/${section}`, {
          page: Math.max(1, result.total_pages),
        });
      }
      const { items, ...meta } = result;
      this.data.update(
        (current) =>
          current && {
            ...current,
            [section]: items,
            pagination: { ...current.pagination, [section]: meta },
          },
      );
    } catch (e) {
      this.listErrors.update((value) => ({ ...value, [section]: errorMessage(e) }));
    } finally {
      this.busy.update((value) => ({ ...value, [section]: false }));
    }
  }
  firstName = this.auth.user()?.name.split(' ')[0] || 'there';
  greeting =
    new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening';
  constructor() {
    void this.load();
  }
  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      this.data.set(await this.api.get<Dashboard>('/dashboard'));
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }
}
