import { Component, ElementRef, effect, input, model, viewChild } from '@angular/core';

@Component({
  selector: 'app-action-dialog',
  standalone: true,
  template: `
    <dialog
      #dialog
      [attr.aria-label]="title()"
      (close)="!dialog.open && open.set(false)"
      (click)="dismissBackdrop($event, dialog)"
    >
      <header>
        <h2>{{ title() }}</h2>
        <button
          type="button"
          class="icon-button"
          aria-label="Close"
          autofocus
          (click)="dialog.close()"
        >
          ×
        </button>
      </header>
      <div class="body"><ng-content /></div>
    </dialog>
  `,
  styles: `
    dialog {
      position: fixed;
      inset: 0;
      margin: auto;
      width: min(480px, calc(100vw - 24px));
      max-height: calc(100dvh - 24px);
      padding: 0;
      overflow: hidden;
      border: 1px solid var(--line);
      border-radius: 18px;
      background: var(--white);
      color: var(--ink);
      box-shadow: 0 16px 48px #13231b30;
    }
    dialog[open] {
      display: flex;
      flex-direction: column;
    }
    dialog::backdrop {
      background: #13231b85;
    }
    header {
      display: flex;
      flex: none;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 18px;
      border-bottom: 1px solid var(--line);
    }
    h2 {
      font-size: 19px;
      margin: 0;
    }
    header button {
      flex-shrink: 0;
    }
    .body {
      min-height: 0;
      overflow: auto;
      overscroll-behavior: contain;
      padding: 14px clamp(14px, 4vw, 22px) 20px;
    }
    @media (max-width: 600px) {
      dialog {
        inset: auto 0 0;
        margin-bottom: max(8px, env(safe-area-inset-bottom));
        max-height: min(90dvh, calc(100dvh - env(safe-area-inset-bottom) - 16px));
      }
    }
  `,
})
export class ActionDialogComponent {
  readonly title = input.required<string>();
  readonly open = model(false);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    effect(() => {
      const dialog = this.dialog()?.nativeElement;
      if (!dialog) return;
      if (this.open() && !dialog.open) dialog.showModal();
      else if (!this.open() && dialog.open) dialog.close();
    });
  }

  protected dismissBackdrop(event: MouseEvent, dialog: HTMLDialogElement) {
    if (event.target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (
      event.clientX < left ||
      event.clientX > right ||
      event.clientY < top ||
      event.clientY > bottom
    ) {
      dialog.close();
    }
  }
}
