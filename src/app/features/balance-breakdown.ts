import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Dashboard } from '../core/models';
import { ActionDialogComponent } from '../shared/action-dialog';
import { MoneyPipe, StateComponent } from '../shared/ui';

type PersonBalance = Dashboard['people_balances'][number];
type Breakdown = 'net' | 'receivable' | 'payable';

const sections = [
  {
    key: 'receivable',
    heading: 'People who owe you',
    type: 'MONEY_LENT',
    empty: 'No outstanding balances to collect.',
  },
  {
    key: 'payable',
    heading: 'People you owe',
    type: 'MONEY_BORROWED',
    empty: 'No outstanding balances to repay.',
  },
] as const;

@Component({
  selector: 'app-balance-breakdown',
  standalone: true,
  imports: [ActionDialogComponent, MoneyPipe, RouterLink, StateComponent],
  template: `
    <app-action-dialog [title]="title()" [(open)]="open">
      @if (loading() || error()) {
        <app-state [loading]="loading()" [error]="error()" (retry)="load()" />
      } @else {
        <p class="scope">Outstanding personal balances by person and currency.</p>
        @for (section of visibleSections(); track section.key) {
          <section>
            <h3>{{ section.heading }}</h3>
            @if (section.rows.length) {
              <ul>
                @for (person of section.rows; track person.contact_id + ':' + person.currency) {
                  <li>
                    <a [routerLink]="['/people', person.contact_id]" (click)="open.set(false)">
                      <span class="person">{{ person.name }}</span>
                      <strong
                        [class.amount-receivable]="section.key === 'receivable'"
                        [class.amount-payable]="section.key === 'payable'"
                        >{{ person.amount | money: person.currency }}</strong
                      >
                      <span aria-hidden="true">›</span>
                    </a>
                  </li>
                }
              </ul>
            } @else {
              <p class="empty">{{ section.empty }}</p>
            }
          </section>
        }
      }
    </app-action-dialog>
  `,
  styles: `
    .scope,
    .empty {
      margin: 0;
      color: var(--muted-strong);
      font-size: 13px;
    }
    section {
      margin-top: 16px;
    }
    h3 {
      margin-bottom: 7px;
      font-size: 14px;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
      border: 1px solid var(--line);
      border-radius: 10px;
    }
    li + li {
      border-top: 1px solid var(--line);
    }
    a {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, auto) auto;
      align-items: center;
      gap: 10px;
      min-height: 46px;
      padding: 8px 10px;
      font-size: 13px;
      overflow-wrap: anywhere;
    }
    a:hover {
      background: var(--paper);
    }
    a:focus-visible {
      outline-offset: -2px;
    }
    .person {
      font-weight: 550;
    }
    strong {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class BalanceBreakdownComponent {
  private readonly api = inject(Api);
  private readonly mode = signal<Breakdown>('net');
  private readonly balances = signal<PersonBalance[]>([]);
  protected readonly open = signal(false);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly title = computed(
    () =>
      ({
        net: 'Net balance breakdown',
        receivable: 'You’ll receive',
        payable: 'You owe',
      })[this.mode()],
  );
  protected readonly visibleSections = computed(() =>
    sections
      .filter((section) => this.mode() === 'net' || section.key === this.mode())
      .map((section) => ({
        ...section,
        rows: this.balances().filter((person) => person.transaction_type === section.type),
      })),
  );

  show(mode: Breakdown) {
    this.mode.set(mode);
    this.open.set(true);
    void this.load();
  }

  protected async load() {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    try {
      this.balances.set(await this.api.all<PersonBalance>('/dashboard/lists/people_balances'));
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }
}
