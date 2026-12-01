import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Notification, Page } from '../core/models';
import { NotificationDetailComponent } from '../shared/notification-detail';
import { LocalDatePipe, PrettyPipe } from '../shared/ui';

@Component({
  selector: 'app-notification-preview',
  standalone: true,
  imports: [RouterLink, LocalDatePipe, PrettyPipe, NotificationDetailComponent],
  template: `
    <details
      #preview
      (toggle)="preview.open && load()"
      (focusout)="closeOnBlur($event, preview)"
      (keydown.escape)="trigger.focus(); preview.open = false"
    >
      <summary #trigger aria-label="Notifications" title="Notifications">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
        <span>Notifications</span>
      </summary>
      <section class="preview" aria-label="Recent notifications">
        <h2>Recent notifications</h2>
        @if (loading()) {
          <p role="status">Loading notifications…</p>
        } @else if (error()) {
          <p role="alert">{{ error() }}</p>
          <button class="text-button retry" type="button" (click)="load()">Try again</button>
        } @else {
          @for (notification of items(); track notification.id) {
            <button
              type="button"
              class="preview-row"
              aria-haspopup="dialog"
              (click)="trigger.focus(); preview.open = false; detail.open(notification)"
            >
              <span class="preview-entry">
                <strong>{{
                  notification.subject || (notification.notification_type | pretty)
                }}</strong>
                <small>{{ notification.created_at | localDate: true }}</small>
              </span>
              <span
                class="pill"
                [class.sent]="notification.status === 'SENT'"
                [class.failed]="notification.status === 'FAILED'"
                >{{ notification.status | pretty }}</span
              >
            </button>
          } @empty {
            <p>No notifications yet.</p>
          }
        }
        <a routerLink="/notifications" (click)="preview.open = false">View all notifications →</a>
      </section>
    </details>
    <app-notification-detail #detail />
  `,
  styles: `
    details {
      position: relative;
    }
    summary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-height: 40px;
      padding: 8px 12px;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: #fff;
      font-size: 12px;
      font-weight: 550;
      cursor: pointer;
      list-style: none;
    }
    summary::-webkit-details-marker {
      display: none;
    }
    summary svg {
      width: 18px;
      height: 18px;
    }
    summary:hover,
    details[open] summary,
    .preview-row:hover {
      background: #edf3e5;
      color: var(--green);
    }
    summary:focus-visible {
      outline: 2px solid var(--ink);
      outline-offset: 3px;
    }
    .preview {
      position: absolute;
      z-index: 32;
      inset: calc(100% + 10px) 0 auto auto;
      width: 330px;
      max-height: calc(100dvh - 90px);
      overflow-y: auto;
      border: 1px solid var(--line);
      border-radius: 14px;
      background: #fff;
      box-shadow: 0 12px 32px #173e3320;
    }
    h2,
    p,
    .preview > a {
      padding: 12px 16px;
      margin: 0;
    }
    h2 {
      font-size: 14px;
    }
    p,
    small {
      font-size: 12px;
      color: var(--muted-strong);
      font-weight: 400;
    }
    .preview-row,
    .preview > a {
      border-top: 1px solid var(--line);
    }
    .preview-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      width: 100%;
      padding: 10px 16px;
      border-inline: 0;
      border-bottom: 0;
      border-radius: 0;
      color: var(--ink);
      background: transparent;
      text-align: left;
    }
    .preview-entry {
      display: grid;
      gap: 4px;
      min-width: 0;
    }
    .preview-entry strong {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 13px;
    }
    .preview-row .pill {
      flex-shrink: 0;
      background: #f0f1ec;
    }
    .preview-row .sent {
      background: #edf3e5;
      color: var(--green);
    }
    .preview-row .failed {
      background: #fceee9;
      color: var(--danger);
    }
    .preview > a {
      display: block;
      font-size: 13px;
      font-weight: 650;
    }
    .preview-row:focus-visible,
    .preview > a:focus-visible {
      outline-offset: -3px;
    }
    .retry {
      margin-inline: 16px;
    }
    @media (max-width: 1050px) {
      summary {
        width: 40px;
        padding: 0;
      }
      summary span {
        display: none;
      }
    }
  `,
})
export class NotificationPreviewComponent {
  private readonly api = inject(Api);
  protected readonly items = signal<Notification[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');

  protected closeOnBlur(event: FocusEvent, preview: HTMLDetailsElement) {
    if (!(event.relatedTarget instanceof Node) || !preview.contains(event.relatedTarget)) {
      preview.open = false;
    }
  }

  protected async load() {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    try {
      const page = await this.api.get<Page<Notification>>('/notifications', {
        page: 1,
        page_size: 5,
      });
      this.items.set(page.items);
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }
}
