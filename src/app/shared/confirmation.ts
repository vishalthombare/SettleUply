import {
  Component,
  ElementRef,
  Injectable,
  OnDestroy,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NavigationStart, Router } from '@angular/router';

interface ConfirmationOptions {
  title: string;
  message: string;
  label: string;
  destructive?: boolean;
}

@Injectable({ providedIn: 'root' })
export class Confirmation {
  readonly pending = signal<ConfirmationOptions | null>(null);
  private resolve: ((accepted: boolean) => void) | null = null;
  ask(options: ConfirmationOptions): Promise<boolean> {
    if (this.resolve) return Promise.resolve(false);
    this.pending.set(options);
    return new Promise((resolve) => {
      this.resolve = resolve;
    });
  }
  finish(accepted: boolean) {
    const resolve = this.resolve;
    this.resolve = null;
    this.pending.set(null);
    resolve?.(accepted);
  }
}

@Component({
  selector: 'app-confirmation',
  standalone: true,
  template: `<dialog
    #dialog
    aria-labelledby="confirmation-title"
    aria-describedby="confirmation-message"
    (cancel)="close(false, $event)"
  >
    @if (confirmation.pending(); as request) {
      <div class="confirmation-heading">
        <span class="eyebrow">{{ request.destructive ? 'CONFIRM CHANGE' : 'PLEASE CONFIRM' }}</span
        ><button
          type="button"
          class="icon-button"
          aria-label="Close confirmation"
          (click)="close(false)"
        >
          ×
        </button>
      </div>
      <h2 id="confirmation-title">{{ request.title }}</h2>
      <p id="confirmation-message">{{ request.message }}</p>
      <div class="confirmation-actions">
        <button autofocus type="button" class="secondary" (click)="close(false)">Cancel</button
        ><button
          type="button"
          class="primary"
          [class.destructive]="request.destructive"
          (click)="close(true)"
        >
          {{ request.label }}
        </button>
      </div>
    }
  </dialog>`,
  styles: `
    dialog {
      width: min(480px, calc(100vw - 32px));
      max-height: calc(100dvh - 32px);
      overflow: auto;
      padding: 26px;
      border: 1px solid var(--line);
      border-radius: 22px;
      background: var(--paper);
      color: var(--ink);
      box-shadow: 0 24px 80px #13231b40;
    }
    dialog::backdrop {
      background: #13231bb8;
      backdrop-filter: blur(4px);
    }
    .confirmation-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 16px;
    }
    h2 {
      font-size: 23px;
    }
    p {
      color: var(--muted-strong);
      line-height: 1.75;
      overflow-wrap: anywhere;
    }
    .confirmation-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 12px;
      margin-top: 28px;
    }
    .destructive {
      background: var(--danger);
    }
    @media (max-width: 480px) {
      dialog {
        padding: 20px;
      }
      .confirmation-actions button {
        flex: 1;
      }
    }
  `,
})
export class ConfirmationComponent implements OnDestroy {
  confirmation = inject(Confirmation);
  private dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  private navigation = inject(Router).events.subscribe((event) => {
    if (event instanceof NavigationStart) this.close(false);
  });
  constructor() {
    effect(() => {
      const dialog = this.dialog()?.nativeElement;
      if (!dialog) return;
      if (this.confirmation.pending()) {
        if (!dialog.open) dialog.showModal();
      } else if (dialog.open) dialog.close();
    });
  }
  close(accepted: boolean, event?: Event) {
    event?.preventDefault();
    this.dialog()?.nativeElement.close();
    this.confirmation.finish(accepted);
  }
  ngOnDestroy() {
    this.navigation.unsubscribe();
    this.confirmation.finish(false);
  }
}
