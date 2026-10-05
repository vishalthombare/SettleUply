import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Page, Activity } from '../core/models';
import {
  StateComponent,
  PaginationComponent,
  ActivityListComponent,
  PrettyPipe,
} from '../shared/ui';

@Component({
  standalone: true,
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
    .page-heading {
      margin-bottom: 24px;
      gap: 16px;
    }
    .page-heading h1 {
      font-size: clamp(26px, 3vw, 36px);
      line-height: 1.2;
      margin: 0;
    }
    .page-heading .eyebrow {
      font-size: 10px;
      margin-bottom: 8px;
    }
    .page-heading p {
      margin-top: 8px;
    }
    .page-heading > .button {
      flex-shrink: 0;
    }
    .active-filter-bar {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 8px;
      font-size: 12px;
      color: var(--muted);
    }
    .filter-disclosure {
      margin-bottom: 16px;
    }
    .filter-disclosure summary {
      display: flex;
      align-items: center;
      gap: 8px;
      width: fit-content;
      min-height: 44px;
      padding: 8px 14px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: white;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      list-style: none;
    }
    .filter-disclosure summary::-webkit-details-marker {
      display: none;
    }
    .filter-disclosure summary::after {
      content: '⌄';
    }
    .filter-disclosure[open] summary::after {
      content: '⌃';
    }
    .filter-disclosure summary:focus-visible {
      outline: 2px solid var(--ink);
      outline-offset: 3px;
    }
    .filter-disclosure .hide-label {
      display: none;
    }
    .filter-disclosure[open] .show-label {
      display: none;
    }
    .filter-disclosure[open] .hide-label {
      display: inline;
    }
    .filter-disclosure .activity-filters {
      margin-top: 10px;
      margin-bottom: 0;
    }
    .activity-filters {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      align-items: end;
      gap: 14px 12px;
      padding: 16px;
      margin-bottom: 20px;
      border: 1px solid var(--line);
      border-radius: 12px;
      background: #fff;
    }
    .activity-filters label {
      display: grid;
      gap: 6px;
      min-width: 0;
      margin: 0;
      font-size: 12px;
    }
    .activity-filters .search-field {
      grid-column: span 2;
    }
    .activity-filters input,
    .activity-filters select,
    .activity-filters button {
      width: 100%;
      min-width: 0;
      height: 44px;
      min-height: 44px;
      margin: 0;
      font-size: 13px;
      border-radius: 8px;
    }
    .activity-filters input {
      padding: 10px 12px;
    }
    .activity-filters select {
      padding: 10px 32px 10px 12px;
      background-position: right 10px center;
    }
    .activity-filters button {
      padding: 10px 12px;
      white-space: nowrap;
    }
    @container (min-width: 1200px) {
      .activity-filters {
        grid-template-columns:
          minmax(180px, 2fr) repeat(3, minmax(130px, 1.2fr)) repeat(2, minmax(140px, 1fr))
          auto;
      }
      .activity-filters .search-field {
        grid-column: auto;
      }
    }
    @container (max-width: 700px) {
      .activity-filters {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        padding: 12px;
      }
      .activity-filters button {
        grid-column: 1 / -1;
      }
      .page-heading {
        flex-wrap: wrap;
      }
    }
    @container (max-width: 360px) {
      .activity-filters {
        grid-template-columns: minmax(0, 1fr);
      }
      .activity-filters .search-field {
        grid-column: auto;
      }
    }
  `,
  imports: [
    FormsModule,
    RouterLink,
    StateComponent,
    PaginationComponent,
    ActivityListComponent,
    PrettyPipe,
  ],
  template: `<div class="page-heading">
      <div>
        <span class="eyebrow">EVERY LITTLE RECORD</span>
        <h1>Your money story.</h1>
        <p>Expenses, repayments, and moments shared.</p>
      </div>
      <a class="button primary" routerLink="/transactions/new">+ Add record</a>
    </div>
    @if (activeFilterCount()) {
      <div class="active-filter-bar" role="status">
        <span
          >{{ activeFilterCount() }} active
          {{ activeFilterCount() === 1 ? 'filter' : 'filters' }}</span
        >
        <button class="text-button" [disabled]="loading()" (click)="clearFilters()">
          Clear filters
        </button>
      </div>
    }
    <details class="filter-disclosure">
      <summary>
        <span class="show-label">Show filters</span><span class="hide-label">Hide filters</span>
      </summary>
      <form class="activity-filters" (ngSubmit)="applyFilters()" aria-label="Activity filters">
        <label class="search-field"
          >Search
          <input
            name="search"
            [(ngModel)]="filters.search"
            placeholder="Search activity…"
            aria-label="Search activity" /></label
        ><label
          >Type<select name="kind" [(ngModel)]="filters.kind">
            <option value="">Every type</option>
            <option value="PERSONAL_EXPENSE">Personal expense</option>
            <option value="MONEY_LENT">Money lent</option>
            <option value="MONEY_BORROWED">Money borrowed</option>
            <option value="SETTLEMENT">Settlement</option>
            <option value="GROUP_EXPENSE">Group expense</option>
          </select></label
        ><label
          >Currency<select name="currency" [(ngModel)]="filters.currency">
            <option value="">All currencies</option>
            @for (c of currencies(); track c) {
              <option [value]="c">{{ c }}</option>
            }
          </select></label
        ><label
          >Status<select name="status" [(ngModel)]="filters.status">
            <option value="">All statuses</option>
            @for (s of statuses; track s) {
              <option [value]="s">{{ s | pretty }}</option>
            }
          </select></label
        ><label>From<input name="from_date" type="date" [(ngModel)]="filters.from_date" /></label
        ><label>To<input name="to_date" type="date" [(ngModel)]="filters.to_date" /></label
        ><button class="primary" type="submit" [disabled]="loading()">Apply filters</button>
      </form>
    </details>
    @if (loading() || error()) {
      <app-state [loading]="loading()" [error]="error()" (retry)="load()" />
    } @else {
      <section class="panel">
        <app-activity-list [items]="data()?.items || []" /><app-pagination
          [page]="data()?.page || 1"
          [totalPages]="data()?.total_pages || 0"
          (change)="load($event)"
        />
      </section>
    }`,
})
export class ActivityPage {
  private api = inject(Api);
  data = signal<Page<Activity> | null>(null);
  loading = signal(true);
  error = signal('');
  currencies = signal<string[]>([]);
  statuses = ['OPEN', 'PARTIALLY_SETTLED', 'SETTLED', 'OVERDUE', 'CANCELLED'];
  filters = { search: '', kind: '', currency: '', status: '', from_date: '', to_date: '' };
  appliedFilters = { ...this.filters };
  activeFilterCount = signal(0);
  async applyFilters() {
    this.appliedFilters = { ...this.filters, search: this.filters.search.trim() };
    await this.load(1);
  }
  async clearFilters() {
    this.filters = { search: '', kind: '', currency: '', status: '', from_date: '', to_date: '' };
    await this.applyFilters();
  }
  constructor() {
    void this.load();
    void this.api
      .get<Record<string, number>>('/currencies')
      .then((c) => this.currencies.set(Object.keys(c)))
      .catch(() => {});
  }
  async load(page = 1) {
    this.loading.set(true);
    this.error.set('');
    try {
      this.data.set(await this.api.get('/activity', { page, ...this.appliedFilters }));
      this.activeFilterCount.set(Object.values(this.appliedFilters).filter(Boolean).length);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }
}
