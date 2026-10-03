import { Component, ElementRef, input, inject, signal, viewChild, OnChanges } from '@angular/core';
import { Api, Toast, errorMessage } from '../core/api';
import { Contact, Page } from '../core/models';
import { ReminderPreview, ShareStatus } from '../core/shared-ledger';
import { MoneyPipe, PaginationComponent } from './ui';

@Component({
  selector: 'app-contact-reminder',
  standalone: true,
  imports: [MoneyPipe, PaginationComponent],
  styles: `
    :host {
      display: block;
      margin: 18px 0;
    }
    dialog {
      width: min(520px, calc(100vw - 32px));
      max-height: 85vh;
      overflow: auto;
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 22px;
      color: var(--ink);
    }
    dialog::backdrop {
      background: #183f3370;
    }
    .share-row {
      display: flex;
      gap: 14px;
      justify-content: space-between;
      flex-wrap: wrap;
      padding: 12px 0;
      border-bottom: 1px solid var(--line);
    }
    .share-row small {
      display: block;
      margin: 4px 0;
    }
    .activity-preview {
      font-size: 12px;
      padding: 10px 0;
      border-bottom: 1px solid var(--line);
      overflow-wrap: anywhere;
    }
  `,
  template: `<button
      class="secondary"
      [disabled]="!contact().email || !contact().is_active || busy()"
      (click)="openPreview()"
    >
      Send Reminder
    </button>
    @if (!contact().email) {
      <p class="muted">Add an email address to this contact to send reminders.</p>
    }
    @if (error() && !preview()) {
      <p class="form-error" role="alert">{{ error() }}</p>
    }
    <dialog #confirmation (cancel)="$event.preventDefault(); closePreview()">
      @if (preview(); as p) {
        <h2>Send payment reminder</h2>
        <p>To {{ contact().name }} · {{ p.recipient }}</p>
        <p>The recipient will see:</p>
        @for (entry of balanceRows(p); track entry.key) {
          <p>
            <strong>{{ entry.label }} {{ entry.amount | money: entry.currency }}</strong>
          </p>
        }
        @for (due of dueDates(p); track due[0]) {
          <p class="muted">Earliest outstanding loan due ({{ due[0] }}): {{ due[1] }}</p>
        }
        @for (entry of p.statement.history.items; track $index) {
          <div class="activity-preview">
            {{ entry.date }} · {{ entry.kind }} · {{ entry.purpose }} ·
            {{ entry.amount | money: entry.currency }}
            @if (entry.due_date) {
              <div>Due {{ entry.due_date }}</div>
            }
          </div>
        }
        <p class="muted">
          The email includes up to five recent activities and a secure {{ p.expires_hours }}-hour
          history link. Email verification is required to view full history.
        </p>
        @if (error()) {
          <p class="form-error" role="alert">{{ error() }}</p>
        }
        <div class="form-actions">
          <button class="secondary" [disabled]="busy()" (click)="closePreview()">Cancel</button
          ><button class="primary" [disabled]="busy()" (click)="send()">
            {{ busy() ? 'Sending…' : 'Send Reminder' }}
          </button>
        </div>
      }
    </dialog>
    <details (toggle)="historyOpened($event)">
      <summary>Reminder and share history</summary>
      @if (historyBusy()) {
        <p role="status">Loading history…</p>
      }
      @if (historyError()) {
        <p class="form-error" role="alert">{{ historyError() }}</p>
        <button class="secondary" (click)="loadHistory()">Retry</button>
      }
      @for (share of history()?.items; track share.id) {
        <div class="share-row">
          <div>
            <strong>{{ share.recipient }}</strong
            ><small>Created {{ share.created_at.slice(0, 10) }} · {{ share.delivery_status }}</small
            ><small>Expires {{ share.expires_at.slice(0, 10) }} · {{ share.status }}</small>
          </div>
          @if (share.status === 'ACTIVE' || share.status === 'PENDING') {
            <button class="text-button danger" [disabled]="busy()" (click)="revoke(share)">
              Revoke access
            </button>
          }
        </div>
      } @empty {
        @if (!historyBusy() && !historyError()) {
          <p>No reminders sent yet.</p>
        }
      }
      <app-pagination
        [page]="history()?.page || 1"
        [totalPages]="history()?.total_pages || 0"
        (change)="loadHistory($event)"
      />
    </details>`,
})
export class ContactReminderComponent implements OnChanges {
  contact = input.required<Contact>();
  private api = inject(Api);
  private toast = inject(Toast);
  dialog = viewChild<ElementRef<HTMLDialogElement>>('confirmation');
  busy = signal(false);
  error = signal('');
  preview = signal<ReminderPreview | null>(null);
  history = signal<Page<ShareStatus> | null>(null);
  historyBusy = signal(false);
  historyError = signal('');
  ngOnChanges() {
    this.history.set(null);
    this.preview.set(null);
    this.error.set('');
  }
  dueDates(p: ReminderPreview) {
    return Object.entries(p.statement.due_dates || {});
  }
  balanceRows(p: ReminderPreview) {
    return [
      ['payables', 'You’ll pay'],
      ['receivables', 'You’ll receive'],
    ].flatMap(([key, label]) =>
      Object.entries(p.statement[key as 'payables' | 'receivables']).map(([currency, amount]) => ({
        key: key + currency,
        label,
        currency,
        amount,
      })),
    );
  }
  async openPreview() {
    if (!this.contact().email || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      this.preview.set(
        await this.api.get<ReminderPreview>(`/contacts/${this.contact().id}/reminders/preview`),
      );
      this.dialog()?.nativeElement.showModal();
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
  closePreview() {
    if (this.busy()) return;
    this.dialog()?.nativeElement.close();
    this.preview.set(null);
  }
  async send() {
    if (!this.preview() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const result = await this.api.send<ShareStatus>(
        'POST',
        `/contacts/${this.contact().id}/reminders/send`,
      );
      this.toast.show('Reminder sent to ' + result.recipient);
      this.dialog()?.nativeElement.close();
      this.preview.set(null);
      await this.loadHistory();
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
  historyOpened(event: Event) {
    if ((event.target as HTMLDetailsElement).open && !this.history()) void this.loadHistory();
  }
  async loadHistory(page = 1) {
    this.historyBusy.set(true);
    this.historyError.set('');
    try {
      this.history.set(
        await this.api.get<Page<ShareStatus>>(`/contacts/${this.contact().id}/ledger-shares`, {
          page,
        }),
      );
    } catch (e) {
      this.historyError.set(errorMessage(e));
    } finally {
      this.historyBusy.set(false);
    }
  }
  async revoke(share: ShareStatus) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.send('POST', `/ledger-shares/${share.id}/revoke`);
      await this.loadHistory(this.history()?.page || 1);
      this.toast.show('Access revoked');
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
