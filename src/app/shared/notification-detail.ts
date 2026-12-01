import { Component, ElementRef, signal, viewChild } from '@angular/core';
import { Notification } from '../core/models';
import { LocalDatePipe, PrettyPipe } from './ui';

@Component({
  selector: 'app-notification-detail',
  standalone: true,
  imports: [LocalDatePipe, PrettyPipe],
  styles: `
    dialog {
      width: min(580px, calc(100vw - 32px));
      max-height: calc(100dvh - 32px);
      padding: 24px;
      border: 1px solid var(--line);
      border-radius: 18px;
      background: var(--paper);
      color: var(--ink);
      overflow: auto;
    }
    dialog::backdrop {
      background: #13231b99;
    }
    .notification-heading {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
    }
    .notification-heading h2 {
      font-size: 20px;
      overflow-wrap: anywhere;
    }
    .notification-heading button {
      flex-shrink: 0;
    }
    .notification-detail {
      margin-top: 20px;
      overflow-wrap: anywhere;
    }
    .notification-detail dl {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
      gap: 16px;
      margin: 0;
    }
    .notification-detail dt {
      font-size: 12px;
      color: var(--muted-strong);
    }
    .notification-detail h3 {
      font-size: 14px;
      margin: 20px 0 6px;
    }
    .notification-detail p {
      white-space: pre-wrap;
      margin: 0;
    }
  `,
  template: `<dialog
    #notificationDialog
    aria-label="Notification details"
    (close)="selected.set(null)"
  >
    <div class="notification-heading">
      <h2>{{ selected()?.subject || 'Notification details' }}</h2>
      <button
        type="button"
        class="icon-button"
        aria-label="Close notification details"
        autofocus
        (click)="notificationDialog.close()"
      >
        ×
      </button>
    </div>
    @if (selected(); as n) {
      <div class="notification-detail">
        <dl>
          <div>
            <dt>Status</dt>
            <dd>{{ n.status | pretty }}</dd>
          </div>
          <div>
            <dt>Type</dt>
            <dd>{{ n.notification_type | pretty }}</dd>
          </div>
          <div>
            <dt>Channel</dt>
            <dd>{{ n.channel === 'SMS' ? 'SMS' : (n.channel | pretty) }}</dd>
          </div>
          <div>
            <dt>Recipient</dt>
            <dd>{{ n.recipient || 'No recipient' }}</dd>
          </div>
          <div>
            <dt>Recorded</dt>
            <dd>{{ n.created_at | localDate: true }}</dd>
          </div>
          @if (n.sent_at) {
            <div>
              <dt>Sent</dt>
              <dd>{{ n.sent_at | localDate: true }}</dd>
            </div>
          }
        </dl>
        @if (n.message) {
          <h3>Message</h3>
          <p>{{ n.message }}</p>
        }
        @if (n.error_message) {
          <h3>Delivery note</h3>
          <p>{{ n.error_message }}</p>
        }
      </div>
    }
  </dialog>`,
})
export class NotificationDetailComponent {
  protected readonly selected = signal<Notification | null>(null);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('notificationDialog');

  open(notification: Notification) {
    this.selected.set(notification);
    this.dialog().nativeElement.showModal();
  }
}
