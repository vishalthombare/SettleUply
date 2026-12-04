import { Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Api, errorMessage, Toast } from '../core/api';
import { Catalog } from '../core/models';
import { Confirmation } from '../shared/confirmation';
import { StateComponent } from '../shared/ui';

type CatalogType = 'categories' | 'payment-methods';

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, StateComponent],
  template: `
    <div class="page-heading">
      <div>
        <h1>Categories &amp; payment methods</h1>
        <p>Manage the shared options people can select when recording a transaction.</p>
      </div>
    </div>
    <div class="segmented catalog-tabs" role="group" aria-label="Catalog">
      @for (tab of tabs; track tab.type) {
        <button
          type="button"
          [class.selected]="type() === tab.type"
          [attr.aria-pressed]="type() === tab.type"
          [disabled]="busy() || loading()"
          (click)="selectType(tab.type)"
        >
          {{ tab.label }}
        </button>
      }
    </div>
    @if (loading() || loadError()) {
      <app-state [loading]="loading()" [error]="loadError()" (retry)="load()" />
    } @else {
      <form class="panel form-panel catalog-form" (submit)="$event.preventDefault(); save()">
        <label
          >{{ editing() ? 'Edit name' : 'New name' }}
          <input [formControl]="name" maxlength="80" required />
        </label>
        <div class="catalog-actions">
          @if (editing()) {
            <button type="button" class="secondary" [disabled]="busy()" (click)="clearEdit()">
              Cancel
            </button>
          }
          <button type="submit" class="primary" [disabled]="busy() || !name.value.trim()">
            {{ editing() ? 'Save changes' : 'Add option' }}
          </button>
        </div>
      </form>
      @if (error()) {
        <p class="form-error" role="alert">{{ error() }}</p>
      }
      <section class="panel" aria-label="Shared options">
        @for (item of items(); track item.id) {
          <div class="record catalog-row">
            <span class="record-main"
              ><strong>{{ item.name }}</strong></span
            >
            @if (!item.is_active) {
              <span class="pill">Archived</span>
            }
            <div class="catalog-actions">
              <button type="button" class="text-button" [disabled]="busy()" (click)="edit(item)">
                Edit
              </button>
              <button
                type="button"
                class="text-button"
                [class.danger]="item.is_active"
                [disabled]="busy()"
                (click)="toggleActive(item)"
              >
                {{ item.is_active ? 'Archive' : 'Restore' }}
              </button>
            </div>
          </div>
        } @empty {
          <app-state title="No shared options yet" />
        }
      </section>
    }
  `,
  styles: `
    .catalog-tabs {
      max-width: 360px;
    }
    .catalog-form {
      display: flex;
      align-items: flex-end;
      flex-wrap: wrap;
      gap: 12px;
      max-width: none;
      padding: 18px;
    }
    .catalog-form label {
      flex: 1 1 180px;
      min-width: 0;
      margin: 0;
    }
    .catalog-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .catalog-row {
      flex-wrap: wrap;
    }
    .catalog-row .record-main {
      flex-basis: 120px;
    }
  `,
})
export class AdminCatalogsPage {
  private readonly api = inject(Api);
  private readonly toast = inject(Toast);
  private readonly confirmation = inject(Confirmation);
  protected readonly tabs = [
    { type: 'categories', label: 'Categories' },
    { type: 'payment-methods', label: 'Payment methods' },
  ] as const;
  protected readonly type = signal<CatalogType>('categories');
  protected readonly items = signal<Catalog[]>([]);
  protected readonly editing = signal<Catalog | null>(null);
  protected readonly name = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(80)],
  });
  protected readonly busy = signal(false);
  protected readonly loading = signal(true);
  protected readonly loadError = signal('');
  protected readonly error = signal('');

  constructor() {
    void this.load();
  }

  protected selectType(type: CatalogType) {
    if (type === this.type()) return;
    this.type.set(type);
    this.clearEdit();
    this.error.set('');
    void this.load();
  }

  protected async load() {
    this.loading.set(true);
    this.loadError.set('');
    try {
      this.items.set(await this.api.all<Catalog>(`/admin/${this.type()}`));
    } catch (error) {
      this.loadError.set(errorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }

  protected edit(item: Catalog) {
    this.editing.set(item);
    this.name.setValue(item.name);
  }

  protected clearEdit() {
    this.editing.set(null);
    this.name.reset();
  }

  protected async save() {
    const name = this.name.value.trim();
    if (!name || this.name.invalid) return;
    await this.persist(name, this.editing(), this.editing()?.is_active ?? true);
  }

  protected async toggleActive(item: Catalog) {
    if (
      item.is_active &&
      !(await this.confirmation.ask({
        title: 'Archive shared option',
        message: `Archive “${item.name}” for everyone? Existing records can keep this option.`,
        label: 'Archive',
        destructive: true,
      }))
    )
      return;
    await this.persist(item.name, item, !item.is_active);
  }

  private async persist(name: string, item: Catalog | null, active: boolean) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const path = `/admin/${this.type()}`;
      await this.api.send(item ? 'PATCH' : 'POST', item ? `${path}/${item.id}` : path, {
        name,
        icon: item?.icon ?? null,
        is_active: active,
      });
      this.clearEdit();
      this.toast.show('Shared option saved');
      await this.load();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
