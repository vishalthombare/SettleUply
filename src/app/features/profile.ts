import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink, Router } from '@angular/router';
import { Api, errorMessage, Toast } from '../core/api';
import { Auth } from '../core/auth';
import { Preferences } from '../core/preferences';
import { Settings, User } from '../core/models';
import { PasswordFieldComponent } from '../shared/password-field';

@Component({
  standalone: true,
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
    .page-heading {
      margin-bottom: 22px;
    }
    .page-heading h1 {
      font-size: 30px;
      line-height: 1.2;
      margin: 0;
    }
    .page-heading p {
      margin-top: 8px;
    }
    .settings-grid {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
      gap: 20px;
    }
    .settings-grid > div {
      min-width: 0;
    }
    .form-panel {
      padding: 22px;
      border-radius: 14px;
      max-width: none;
      margin-bottom: 20px;
      min-width: 0;
    }
    .form-panel h2 {
      font-size: 17px;
      margin: 0 0 18px;
    }
    .form-panel h3 {
      font-size: 15px;
      margin: 22px 0 6px;
    }
    .form-panel label {
      margin-bottom: 14px;
    }
    .form-grid {
      gap: 12px;
    }
    .form-panel input:not([type='checkbox']),
    .form-panel select {
      min-width: 0;
      font-size: 13px;
    }
    .profile-identity {
      display: flex;
      gap: 12px;
      align-items: center;
      padding-bottom: 18px;
      margin-bottom: 18px;
      border-bottom: 1px solid var(--line);
    }
    .profile-identity > div {
      min-width: 0;
    }
    .profile-identity strong,
    .profile-identity small {
      display: block;
      overflow-wrap: anywhere;
    }
    .profile-identity small {
      color: var(--muted);
      margin-top: 4px;
      font-size: 12px;
    }
    .security-help {
      display: block;
      line-height: 1.6;
      font-size: 12px;
    }
    .notification-help {
      font-size: 12px;
      line-height: 1.5;
      margin: 0 0 12px;
    }
    .preference-heading,
    .preference-row {
      grid-template-columns: minmax(0, 1fr) 48px 48px;
      gap: 8px;
      padding: 9px 0;
    }
    .preference-row input {
      accent-color: #173f32;
      cursor: pointer;
    }
    .preference-row strong {
      font-weight: 500;
    }
    .preferences-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      flex-wrap: wrap;
      margin-top: 20px;
    }
    .preferences-actions a {
      font-size: 12px;
    }
    @container (max-width: 850px) {
      .settings-grid {
        grid-template-columns: minmax(0, 1fr);
        gap: 0;
      }
    }
    @container (max-width: 500px) {
      .form-panel {
        padding: 16px;
      }
      .page-heading h1 {
        font-size: 25px;
      }
      .form-grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .preferences-actions {
        align-items: stretch;
        flex-direction: column;
      }
      .preferences-actions button {
        width: 100%;
      }
    }
  `,
  imports: [ReactiveFormsModule, RouterLink, PasswordFieldComponent],
  template: `<div class="page-heading">
      <div>
        <h1>Your profile</h1>
        <p>Manage your details, preferences, and security.</p>
      </div>
      <button class="secondary" (click)="logout()">Sign out ↗</button>
    </div>
    <div class="settings-grid">
      <div>
        <form class="panel form-panel" [formGroup]="profile" (ngSubmit)="saveProfile()">
          <div class="profile-identity">
            <span class="avatar">{{ auth.user()?.name?.slice(0, 1) }}</span>
            <div>
              <strong>{{ auth.user()?.name }}</strong
              ><small>{{ auth.user()?.email }}</small>
            </div>
          </div>
          <h2>Personal information</h2>
          <label>Full name<input formControlName="name" /></label
          ><label>Email<input [value]="auth.user()?.email" disabled /></label
          ><label>Phone<input formControlName="phone" type="tel" /></label
          ><button class="primary" [disabled]="busy() || profile.invalid">Save profile</button>
        </form>
        <form class="panel form-panel" [formGroup]="security" (ngSubmit)="changePassword()">
          <h2>Security</h2>
          <app-password-field
            inputId="current-password"
            label="Current password"
            [control]="security.controls.current_password"
            autocomplete="current-password"
          />
          <app-password-field
            inputId="new-password"
            label="New password"
            [control]="security.controls.new_password"
            autocomplete="new-password"
          />
          <small class="muted security-help"
            >10+ characters, uppercase, lowercase, and a number. Changing your password signs out
            all sessions.</small
          ><button class="secondary" [disabled]="busy() || security.invalid">
            Change password
          </button>
        </form>
      </div>
      <form class="panel form-panel" [formGroup]="settings" (ngSubmit)="saveSettings()">
        <h2>Preferences</h2>
        <div class="form-grid">
          <label
            >Default currency<select formControlName="default_currency">
              @for (c of currencies(); track c) {
                <option [value]="c">{{ c === 'INR' ? 'INR — Indian rupee' : c }}</option>
              }
            </select></label
          ><label
            >Timezone<select formControlName="timezone">
              @for (z of zones; track z) {
                <option [value]="z">
                  {{ z === 'Asia/Kolkata' ? 'India · IST (UTC+05:30)' : z.replaceAll('_', ' ') }}
                </option>
              }
              @if (!zones.includes(settings.controls.timezone.value)) {
                <option [value]="settings.controls.timezone.value">
                  {{ settings.controls.timezone.value }}
                </option>
              }
            </select></label
          >
        </div>
        <label
          >Default reminder lead time (days)<input
            type="number"
            min="0"
            max="365"
            formControlName="default_reminder_days_before"
        /></label>
        <h3>Notifications</h3>
        <p class="muted notification-help">
          Choose your default notification preferences. Each transaction can override these.
        </p>
        <div class="preference-heading">
          <span>Notification</span><span>Email</span><span>SMS</span>
        </div>
        @for (p of preferencesList; track p.key) {
          <div class="preference-row">
            <strong>{{ p.label }}</strong
            ><input
              type="checkbox"
              [formControlName]="'email_' + p.key"
              [attr.aria-label]="p.label + ' email'"
            /><input
              type="checkbox"
              [formControlName]="'sms_' + p.key"
              [attr.aria-label]="p.label + ' SMS'"
            />
          </div>
        }
        <div class="preferences-actions">
          <a routerLink="/notifications">Notification history →</a>
          <button class="primary" [disabled]="busy() || !ready() || settings.invalid">
            Save preferences
          </button>
        </div>
      </form>
    </div>
    @if (error()) {
      <p class="form-error" role="alert">{{ error() }}</p>
    }`,
})
export class ProfilePage {
  auth = inject(Auth);
  private api = inject(Api);
  private fb = inject(FormBuilder);
  private toast = inject(Toast);
  private prefs = inject(Preferences);
  private router = inject(Router);
  busy = signal(false);
  ready = signal(false);
  error = signal('');
  currencies = signal<string[]>([]);
  zones = [
    'Asia/Kolkata',
    'UTC',
    'Asia/Kuala_Lumpur',
    'Asia/Singapore',
    'Asia/Tokyo',
    'Europe/London',
    'America/New_York',
    'Australia/Sydney',
  ];
  preferencesList = [
    { key: 'transaction_notifications', label: 'Transactions' },
    { key: 'due_reminders', label: 'Due reminders' },
    { key: 'settlement_notifications', label: 'Settlements' },
    { key: 'group_notifications', label: 'Group activity' },
  ];
  profile = this.fb.nonNullable.group({
    name: [this.auth.user()?.name || '', Validators.required],
    phone: [this.auth.user()?.phone || ''],
  });
  security = this.fb.nonNullable.group({
    current_password: ['', Validators.required],
    new_password: ['', Validators.required],
  });
  settings = this.fb.nonNullable.group({
    default_currency: ['INR'],
    timezone: ['Asia/Kolkata'],
    default_reminder_days_before: [3],
    email_transaction_notifications: [false],
    sms_transaction_notifications: [false],
    email_due_reminders: [false],
    sms_due_reminders: [false],
    email_settlement_notifications: [false],
    sms_settlement_notifications: [false],
    email_group_notifications: [false],
    sms_group_notifications: [false],
  });
  constructor() {
    void this.load();
  }
  async load() {
    try {
      this.settings.patchValue(await this.prefs.load());
      const currencies = Object.keys(await this.api.get<Record<string, number>>('/currencies'));
      this.currencies.set(
        currencies.sort((a, b) => (a === 'INR' ? -1 : b === 'INR' ? 1 : a.localeCompare(b))),
      );
      this.ready.set(true);
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }
  async run(action: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await action();
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
  async saveProfile() {
    this.profile.markAllAsTouched();
    if (this.profile.invalid || !this.profile.controls.name.value.trim()) return;
    await this.run(async () => {
      const u = await this.api.send<User>('PATCH', '/users/me', this.profile.getRawValue());
      this.auth.user.set(u);
      this.toast.show('Profile saved');
    });
  }
  async saveSettings() {
    this.settings.markAllAsTouched();
    if (!this.ready() || this.settings.invalid) return;
    await this.run(async () => {
      const s = await this.api.send<Settings>('PATCH', '/settings', this.settings.getRawValue());
      this.prefs.apply(s);
      this.toast.show('Preferences saved');
    });
  }
  async changePassword() {
    this.security.markAllAsTouched();
    if (
      this.security.invalid ||
      !this.security.controls.current_password.value.trim() ||
      !this.security.controls.new_password.value.trim()
    )
      return;
    await this.run(async () => {
      await this.api.send('POST', '/auth/change-password', this.security.getRawValue());
      this.auth.clear();
      this.toast.show('Password changed. Please sign in again.');
      await this.router.navigateByUrl('/auth/login');
    });
  }
  async logout() {
    await this.run(() => this.auth.logout());
  }
}
