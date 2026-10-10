import { Component, ElementRef, ViewChild, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Api, errorMessage, Toast } from '../core/api';
import { User, Page } from '../core/models';
import { StateComponent, PaginationComponent, PrettyPipe, LocalDatePipe } from '../shared/ui';

@Component({
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    StateComponent,
    PaginationComponent,
    PrettyPipe,
    LocalDatePipe,
  ],
  styleUrl: './admin.scss',
  template: `<div class="page-heading">
      <div>
        <span class="eyebrow">ADMINISTRATOR SPACE</span>
        <h1>User management</h1>
        <p>Review registrations and manage account access.</p>
      </div>
      <a class="button secondary" routerLink="/admin/users/pending">Pending registrations</a>
    </div>
    <div class="admin-stats">
      @for (s of statLabels; track s.key) {
        <div class="panel" [attr.data-status]="s.key">
          <span>{{ s.label }}</span
          ><strong>{{ stats()[s.key] || 0 }}</strong>
        </div>
      }
    </div>
    <form class="admin-filter-panel" (ngSubmit)="applyFilters()">
      <label class="admin-search"
        >Search people<input name="search" [(ngModel)]="search" placeholder="Name or email address"
      /></label>
      <label
        >Account status<select name="status" [(ngModel)]="status">
          <option value="">All statuses</option>
          @for (s of statuses; track s) {
            <option [value]="s">{{ s | pretty }}</option>
          }
        </select></label
      >
      <div class="filter-actions">
        <button class="primary" [disabled]="loading()">Apply filters</button
        ><button type="button" class="secondary" [disabled]="loading()" (click)="resetFilters()">
          Reset
        </button>
      </div>
    </form>
    @if (loading() || error()) {
      <app-state [loading]="loading()" [error]="error()" (retry)="load()" />
    } @else {
      <section class="panel admin-directory">
        <div class="directory-heading">
          <div>
            <h2>People directory</h2>
            <p class="muted">Review accounts and manage sign-in access.</p>
          </div>
          <span class="pill">{{ data()?.total || 0 }} users</span>
        </div>
        <div class="admin-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Person</th>
                <th>Sign-in method</th>
                <th>Registered</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (u of data()?.items; track u.id) {
                <tr>
                  <td data-label="Person">
                    <div class="person-cell">
                      <span class="person-avatar" aria-hidden="true">{{
                        u.name.slice(0, 1).toUpperCase()
                      }}</span>
                      <div>
                        <button class="text-button person-name" (click)="details(u.id)">
                          <strong>{{ u.name }}</strong>
                        </button>
                        <small>{{ u.email }}</small
                        ><small>{{ u.phone || 'No phone number' }}</small>
                      </div>
                    </div>
                  </td>
                  <td data-label="Sign-in method">
                    <span class="login-method">{{
                      u.login_otp_required === false ? 'Password only' : 'Password + OTP'
                    }}</span>
                  </td>
                  <td data-label="Registered">{{ u.created_at | localDate }}</td>
                  <td data-label="Status">
                    <span class="pill account-status" [attr.data-status]="u.status">{{
                      u.status | pretty
                    }}</span>
                  </td>
                  <td data-label="Actions">
                    <div class="row-actions">
                      @if (u.role !== 'ADMIN') {
                        <button
                          class="text-button"
                          [disabled]="busy()"
                          (click)="action(u, 'login-settings')"
                        >
                          Login settings
                        </button>
                        @if (u.status === 'PENDING_APPROVAL') {
                          <button
                            class="secondary"
                            [disabled]="busy()"
                            (click)="action(u, 'approve')"
                          >
                            Approve</button
                          ><button
                            class="text-button danger"
                            [disabled]="busy()"
                            (click)="action(u, 'reject')"
                          >
                            Reject
                          </button>
                        } @else if (u.status === 'ACTIVE') {
                          <button
                            class="text-button danger"
                            [disabled]="busy()"
                            (click)="action(u, 'suspend')"
                          >
                            Suspend
                          </button>
                        } @else if (u.status === 'SUSPENDED' || u.status === 'REJECTED') {
                          <button
                            class="secondary"
                            [disabled]="busy()"
                            (click)="action(u, 'reactivate')"
                          >
                            Reactivate
                          </button>
                        }
                      } @else {
                        <span class="muted">Administrator</span>
                      }
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="5" class="admin-empty">
                    <strong>No matching users</strong>
                    <p>Try another name, email address, or account status.</p>
                    <button class="secondary" (click)="resetFilters()">Clear filters</button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <div class="directory-footer">
          <span class="muted">{{ rangeLabel() }}</span
          ><app-pagination
            [page]="data()?.page || 1"
            [totalPages]="data()?.total_pages || 0"
            (change)="load($event)"
          />
        </div>
      </section>
    }
    <dialog
      #accessDialog
      class="admin-access-dialog"
      aria-labelledby="access-title"
      (cancel)="cancelAction($event)"
    >
      @if (pendingAction(); as pending) {
        <form (ngSubmit)="confirmAction()">
          <div class="section-heading">
            <div>
              <span class="eyebrow">ACCOUNT ACCESS</span>
              <h2 id="access-title">
                {{ pending.action === 'login-settings' ? 'Login settings' : actionTitle() }}
              </h2>
            </div>
            <button
              type="button"
              class="icon-button"
              aria-label="Close dialog"
              [disabled]="busy()"
              (click)="cancelAction()"
            >
              ×
            </button>
          </div>
          <div class="admin-person">
            <strong>{{ pending.user.name }}</strong
            ><span>{{ pending.user.email }}</span
            ><span class="pill">{{ pending.user.status | pretty }}</span>
          </div>
          <p class="muted">{{ actionDescription() }}</p>
          @if (pending.action === 'login-settings') {
            <label
              >Sign-in method
              <select name="loginMethod" [(ngModel)]="loginOtpRequired" [disabled]="busy()">
                <option [ngValue]="true">Password + email OTP</option>
                <option [ngValue]="false">Password only</option>
              </select>
            </label>
            <p class="muted">
              {{
                loginOtpRequired
                  ? 'An email code is required after the password is verified.'
                  : 'A valid password signs this user in directly. No sign-in OTP is sent.'
              }}
            </p>
          }
          @if (actionError()) {
            <p class="form-error" role="alert">{{ actionError() }}</p>
          }
          <div class="admin-dialog-actions">
            <button type="button" class="secondary" [disabled]="busy()" (click)="cancelAction()">
              Cancel
            </button>
            <button type="submit" class="primary" [disabled]="busy()">
              {{ busy() ? 'Saving…' : actionTitle() }}
            </button>
          </div>
        </form>
      }
    </dialog>
    <dialog
      #detailsDialog
      class="admin-access-dialog"
      aria-labelledby="details-title"
      (close)="selected.set(null)"
    >
      @if (selected(); as u) {
        <div class="section-heading">
          <div>
            <span class="eyebrow">USER DETAILS</span>
            <h2 id="details-title">{{ u.name }}</h2>
          </div>
          <button
            class="icon-button"
            aria-label="Close user details"
            (click)="detailsDialog.close()"
          >
            ×
          </button>
        </div>
        <dl class="user-details">
          <div>
            <dt>Email address</dt>
            <dd>{{ u.email }}</dd>
          </div>
          <div>
            <dt>Phone number</dt>
            <dd>{{ u.phone || 'Not provided' }}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>
              <span class="pill account-status" [attr.data-status]="u.status">{{
                u.status | pretty
              }}</span>
            </dd>
          </div>
          <div>
            <dt>Role</dt>
            <dd>{{ u.role | pretty }}</dd>
          </div>
          <div>
            <dt>Sign-in method</dt>
            <dd>{{ u.login_otp_required === false ? 'Password only' : 'Password + email OTP' }}</dd>
          </div>
          <div>
            <dt>Registered</dt>
            <dd>{{ u.created_at | localDate }}</dd>
          </div>
        </dl>
        <div class="admin-dialog-actions">
          <button class="secondary" (click)="detailsDialog.close()">Close</button>
        </div>
      }
    </dialog>`,
})
export class AdminPage {
  private api = inject(Api);
  private route = inject(ActivatedRoute);
  private toast = inject(Toast);
  stats = signal<Record<string, number>>({});
  data = signal<Page<User> | null>(null);
  loading = signal(true);
  error = signal('');
  busy = signal(false);
  selected = signal<User | null>(null);
  @ViewChild('accessDialog') accessDialog!: ElementRef<HTMLDialogElement>;
  pendingAction = signal<{ user: User; action: string } | null>(null);
  actionError = signal('');
  loginOtpRequired = true;
  @ViewChild('detailsDialog') detailsDialog!: ElementRef<HTMLDialogElement>;
  private appliedSearch = '';
  private appliedStatus = this.route.snapshot.data['pending'] ? 'PENDING_APPROVAL' : '';
  search = '';
  status = this.route.snapshot.data['pending'] ? 'PENDING_APPROVAL' : '';
  statuses = ['PENDING_VERIFICATION', 'PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'REJECTED'];
  statLabels = [
    { key: 'total', label: 'Total people' },
    { key: 'PENDING_APPROVAL', label: 'Pending approval' },
    { key: 'ACTIVE', label: 'Active' },
    { key: 'SUSPENDED', label: 'Suspended' },
    { key: 'REJECTED', label: 'Rejected' },
  ];
  constructor() {
    void this.load();
  }
  applyFilters() {
    this.appliedSearch = this.search.trim();
    this.appliedStatus = this.status;
    void this.load(1);
  }
  resetFilters() {
    this.search = '';
    this.status = '';
    this.applyFilters();
  }
  rangeLabel() {
    const page = this.data();
    if (!page?.items.length) return '0 users shown';
    const start = (page.page - 1) * page.page_size + 1;
    return `Showing ${start}–${start + page.items.length - 1} of ${page.total} users`;
  }
  async load(page = 1) {
    this.loading.set(true);
    this.error.set('');
    try {
      const [stats, users] = await Promise.all([
        this.api.get<Record<string, number>>('/admin'),
        this.api.get<Page<User>>('/admin/users', {
          page,
          page_size: 5,
          search: this.appliedSearch,
          status: this.appliedStatus,
        }),
      ]);
      if (!users.items.length && users.total > 0 && page > users.total_pages) {
        await this.load(users.total_pages);
        return;
      }
      this.stats.set(stats);
      this.data.set(users);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }
  action(user: User, action: string) {
    if (this.busy()) return;
    this.pendingAction.set({ user, action });
    this.loginOtpRequired = user.login_otp_required !== false;
    this.actionError.set('');
    this.accessDialog.nativeElement.showModal();
  }
  actionTitle() {
    return (
      {
        approve: 'Approve account',
        reject: 'Reject registration',
        suspend: 'Suspend account',
        reactivate: 'Reactivate account',
        'login-settings': 'Save login settings',
      } as Record<string, string>
    )[this.pendingAction()?.action || ''];
  }
  actionDescription() {
    return (
      {
        approve: 'Allow this person to sign in and use their account.',
        reject: 'Decline this registration. This person will not be able to sign in.',
        suspend: 'Block sign-in and end existing sessions for this account.',
        reactivate: 'Restore this person’s access to their account.',
        'login-settings':
          'Choose how this user signs in. Saving a change ends existing sessions and pending sign-in attempts.',
      } as Record<string, string>
    )[this.pendingAction()?.action || ''];
  }
  cancelAction(event?: Event) {
    event?.preventDefault();
    if (this.busy()) return;
    this.accessDialog.nativeElement.close();
    this.pendingAction.set(null);
  }
  async confirmAction() {
    const pending = this.pendingAction();
    if (!pending || this.busy()) return;
    this.busy.set(true);
    this.actionError.set('');
    try {
      await this.api.send(
        pending.action === 'login-settings' ? 'PATCH' : 'POST',
        `/admin/users/${pending.user.id}/${pending.action}`,
        pending.action === 'login-settings'
          ? { login_otp_required: this.loginOtpRequired }
          : undefined,
      );
      this.accessDialog.nativeElement.close();
      this.pendingAction.set(null);
      this.toast.show('Account updated');
      await this.load(this.data()?.page || 1);
    } catch (e) {
      this.actionError.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
  async details(id: number) {
    try {
      this.selected.set(await this.api.get<User>(`/admin/users/${id}`));
      this.detailsDialog.nativeElement.showModal();
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }
}
