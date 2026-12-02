import { Component, input, signal } from '@angular/core';
import { FormControl, FormsModule } from '@angular/forms';

@Component({
  selector: 'app-date-picker',
  standalone: true,
  imports: [FormsModule],
  styles: `
    :host {
      display: block;
      min-width: 0;
      align-self: start;
    }
    .caption {
      display: block;
      font-weight: 550;
      font-size: 12px;
      margin-bottom: 8px;
    }
    .trigger {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background: white;
      border: 1px solid var(--line);
      border-radius: 10px;
      padding: 10px 12px;
      font-size: 14px;
      color: var(--ink, #19392f);
      text-align: left;
      min-height: 44px;
    }
    .trigger.empty {
      color: var(--muted-strong);
      font-weight: 500;
    }
    .trigger[aria-invalid='true'] {
      border-color: var(--danger);
    }
    .calendar {
      width: min(380px, calc(100vw - 24px));
      max-height: calc(100dvh - 24px);
      border: 1px solid var(--line);
      border-radius: 18px;
      padding: clamp(12px, 4vw, 20px);
      background: white;
      color: var(--ink);
      overflow: auto;
      overscroll-behavior: contain;
      box-shadow: 0 16px 48px #183d3030;
    }
    .calendar::backdrop {
      background: #13231b80;
    }
    .calendar-title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
    }
    .calendar-title h2 {
      font-size: 17px;
      margin: 0;
    }
    .heading {
      display: grid;
      grid-template-columns: 36px minmax(0, 1fr) 82px 36px;
      gap: 6px;
      align-items: center;
      margin-bottom: 8px;
    }
    .heading select:not([multiple]):not([size]) {
      min-width: 0;
      width: 100%;
      min-height: 40px;
      height: 40px;
      margin: 0;
      padding: 4px 23px 4px 7px;
      background-position: right 6px center;
      background-size: 12px;
      font-size: 13px;
      border-radius: 6px;
    }
    .heading button {
      min-width: 0;
      min-height: 40px;
      padding: 0;
      border: 0;
      border-radius: 6px;
      font-size: 20px;
      background: var(--paper);
      color: inherit;
    }
    .days {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 2px;
      text-align: center;
    }
    .weekday {
      font-size: 10px;
      color: var(--muted);
      padding-bottom: 4px;
    }
    .day {
      padding: 0;
      min-height: 40px;
      min-width: 0;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: inherit;
      font-size: 12px;
    }
    .day:hover:not(:disabled) {
      background: #edf3e5;
    }
    .day.selected {
      background: #173f32;
      color: white;
    }
    .day.today {
      outline: 1px solid #719557;
      outline-offset: -2px;
    }
    .day:disabled {
      opacity: 0.3;
    }
    .shortcuts {
      display: flex;
      gap: 4px 10px;
      flex-wrap: wrap;
      margin-top: 6px;
    }
    .shortcuts button {
      padding: 5px 7px;
      min-height: 40px;
      font-size: 12px;
    }
    @media (max-width: 600px) {
      .heading select:not([multiple]):not([size]) {
        font-size: 16px;
      }
      .trigger {
        font-size: 16px;
      }
      .caption {
        font-size: 12px;
      }
    }
  `,
  template: `
    <span class="caption">{{ label() }}{{ optional() ? ' (optional)' : '' }}</span>
    <button
      type="button"
      class="trigger"
      [class.empty]="!control().value"
      [attr.aria-label]="label() + ': ' + display()"
      [attr.aria-invalid]="invalid() || null"
      aria-haspopup="dialog"
      [attr.aria-expanded]="opened()"
      [disabled]="control().disabled"
      (click)="open(calendar)"
    >
      <span>{{ display() }}</span
      ><span aria-hidden="true">▦</span>
    </button>
    <dialog
      #calendar
      class="calendar"
      [attr.aria-label]="label() + ' calendar'"
      (close)="!calendar.open && opened.set(false)"
    >
      <div class="calendar-title">
        <h2>{{ label() }}</h2>
        <button
          type="button"
          class="icon-button"
          aria-label="Close calendar"
          autofocus
          (click)="calendar.close()"
        >
          ×
        </button>
      </div>
      @if (opened()) {
        <div class="heading">
          <button
            type="button"
            aria-label="Previous month"
            [disabled]="monthUnavailable(year(), month() - 1)"
            (click)="move(-1)"
          >
            ‹
          </button>
          <select
            aria-label="Month"
            [ngModel]="month()"
            (ngModelChange)="month.set(+$event)"
            [ngModelOptions]="{ standalone: true }"
          >
            @for (name of months; track name; let i = $index) {
              <option [value]="i" [disabled]="monthUnavailable(year(), i)">
                {{ name.slice(0, 3) }}
              </option>
            }
          </select>
          <select
            aria-label="Year"
            [ngModel]="year()"
            (ngModelChange)="setYear(+$event)"
            [ngModelOptions]="{ standalone: true }"
          >
            @for (y of years(); track y) {
              <option [value]="y">{{ y }}</option>
            }
          </select>
          <button type="button" aria-label="Next month" (click)="move(1)">›</button>
        </div>
        <div class="days">
          @for (name of weekdays; track name) {
            <span class="weekday">{{ name }}</span>
          }
          @for (day of days(); track $index) {
            @if (day) {
              <button
                type="button"
                class="day"
                [class.selected]="iso(day) === control().value"
                [class.today]="iso(day) === today()"
                [attr.aria-label]="day + ' ' + months[month()] + ' ' + year()"
                [attr.aria-pressed]="iso(day) === control().value"
                [disabled]="!!min() && iso(day) < min()"
                (click)="selectDate(iso(day), calendar)"
              >
                {{ day }}
              </button>
            } @else {
              <span></span>
            }
          }
        </div>
        <div class="shortcuts">
          <button
            type="button"
            class="text-button"
            [disabled]="!!min() && today() < min()"
            (click)="selectDate(today(), calendar)"
          >
            Today
          </button>
          @if (!optional()) {
            <button
              type="button"
              class="text-button"
              [disabled]="!!min() && yesterday() < min()"
              (click)="selectDate(yesterday(), calendar)"
            >
              Yesterday
            </button>
          }
          @if (optional()) {
            <button
              type="button"
              class="text-button"
              [disabled]="!control().value"
              (click)="selectDate('', calendar)"
            >
              Clear date
            </button>
          }
        </div>
      }
    </dialog>
  `,
})
export class DatePickerComponent {
  control = input.required<FormControl<string | null>>();
  label = input('Date');
  optional = input(false);
  min = input('');
  invalid = input(false);
  today = input.required<string>();
  opened = signal(false);
  month = signal(0);
  year = signal(0);
  months = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  weekdays = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
  display() {
    const value = this.control().value;
    if (!value) return 'Choose a date';
    const [y, m, d] = value.split('-').map(Number);
    return `${d} ${this.months[m - 1].slice(0, 3)} ${y}`;
  }
  open(calendar: HTMLDialogElement) {
    if (calendar.open) return;
    const date = this.control().value || this.today();
    const [year, month] = (date < this.min() ? this.min() : date).split('-').map(Number);
    this.year.set(year);
    this.month.set(month - 1);
    this.opened.set(true);
    calendar.showModal();
  }
  years() {
    const current = Number(this.today().slice(0, 4));
    const start = this.min()
      ? Number(this.min().slice(0, 4))
      : Math.min(current - 100, this.year());
    const end = Math.max(current + 20, this.year());
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }
  monthUnavailable(year: number, month: number) {
    if (!this.min()) return false;
    const [minYear, minMonth] = this.min().split('-').map(Number);
    return year * 12 + month < minYear * 12 + minMonth - 1;
  }
  setYear(year: number) {
    this.year.set(year);
    if (this.monthUnavailable(year, this.month()))
      this.month.set(Number(this.min().slice(5, 7)) - 1);
  }
  iso(day: number) {
    return `${this.year()}-${String(this.month() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  days() {
    const offset = (new Date(Date.UTC(this.year(), this.month(), 1)).getUTCDay() + 6) % 7;
    const count = new Date(Date.UTC(this.year(), this.month() + 1, 0)).getUTCDate();
    return [...Array(offset).fill(0), ...Array.from({ length: count }, (_, i) => i + 1)];
  }
  move(delta: number) {
    if (this.monthUnavailable(this.year(), this.month() + delta)) return;
    const date = new Date(Date.UTC(this.year(), this.month() + delta, 1));
    this.year.set(date.getUTCFullYear());
    this.month.set(date.getUTCMonth());
  }
  yesterday() {
    const date = new Date(this.today() + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() - 1);
    return date.toISOString().slice(0, 10);
  }
  pick(value: string) {
    if (value && this.min() && value < this.min()) return;
    this.control().setValue(value);
    this.control().markAsDirty();
    this.control().markAsTouched();
    this.opened.set(false);
  }
  selectDate(value: string, calendar: HTMLDialogElement) {
    this.pick(value);
    if (!this.opened()) calendar.close();
  }
}
