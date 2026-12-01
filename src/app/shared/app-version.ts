import { Component } from '@angular/core';
import { version } from '../../../package.json';

@Component({
  selector: 'app-version',
  standalone: true,
  template: `<small>Version {{ version }}</small>`,
  styles: `
    :host {
      display: block;
      color: var(--muted-strong);
    }
    small {
      display: inline-block;
      padding: 4px 9px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: #f4f6ef;
      font-size: 11px;
      font-weight: 600;
      line-height: 1.3;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class AppVersionComponent {
  protected readonly version = version;
}
