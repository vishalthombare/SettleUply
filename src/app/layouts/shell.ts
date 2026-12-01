import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Auth } from '../core/auth';
import { Preferences } from '../core/preferences';
import { AppVersionComponent } from '../shared/app-version';
import { NotificationPreviewComponent } from './notification-preview';

@Component({
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    AppVersionComponent,
    NotificationPreviewComponent,
  ],
  styles: `
    .mobile-version,
    .topbar-help {
      display: none;
    }
    .topbar {
      min-height: 76px;
      height: auto;
      padding-block: 12px;
      gap: 20px;
    }
    .header-context {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
      margin-right: auto;
    }
    .header-context strong {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 18px;
      font-weight: 650;
    }
    .header-context small {
      font-size: 11px;
      color: var(--muted-strong);
    }
    .header-actions {
      display: flex;
      align-items: center;
      flex-shrink: 0;
      gap: 8px;
    }
    .header-action {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-height: 40px;
      padding: 8px 12px;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: white;
      font-size: 12px;
      font-weight: 550;
      white-space: nowrap;
    }
    .header-action:hover:not(:disabled),
    .header-action.active {
      background: #edf3e5;
      color: var(--green);
    }
    .header-action svg {
      width: 18px;
      height: 18px;
      flex-shrink: 0;
    }
    .header-account {
      position: relative;
      margin-inline-start: 6px;
      padding-inline-start: 14px;
      border-inline-start: 1px solid var(--line);
    }
    .account-trigger {
      cursor: pointer;
      list-style: none;
      justify-content: flex-start;
      padding: 4px 9px 4px 5px;
    }
    .account-trigger::-webkit-details-marker {
      display: none;
    }
    .account-trigger:focus-visible {
      outline: 2px solid var(--ink);
      outline-offset: 3px;
    }
    .account-trigger .avatar {
      width: 30px;
      height: 30px;
      font-size: 12px;
    }
    .account-label {
      max-width: 130px;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .account-panel {
      position: absolute;
      z-index: 32;
      inset: calc(100% + 10px) 0 auto auto;
      display: grid;
      gap: 3px;
      width: 220px;
      padding: 8px;
      border: 1px solid var(--line);
      border-radius: 14px;
      background: #fff;
      box-shadow: 0 12px 32px #173e3320;
    }
    .account-panel a,
    .account-panel button {
      display: flex;
      align-items: center;
      min-height: 40px;
      width: 100%;
      border: 0;
      border-radius: 8px;
      padding: 8px 12px;
      background: transparent;
      color: var(--ink);
      font-size: 13px;
      text-align: left;
    }
    .account-panel a:hover,
    .account-panel button:hover:not(:disabled),
    .header-account[open] .account-trigger {
      background: #edf3e5;
    }
    .account-panel button {
      color: var(--danger);
    }
    .mobile-admin-sign-out {
      display: none;
    }
    @media (max-width: 1050px) {
      .header-utility span,
      .account-label {
        display: none;
      }
      .header-utility {
        width: 40px;
        padding: 0;
      }
    }
    .topbar .desktop-add {
      min-height: 40px;
      padding: 8px 16px;
      border-radius: 10px;
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .add-symbol {
      font-size: 20px;
      font-weight: 400;
      line-height: 1;
    }
    .mobile-brand img {
      width: 30px;
      height: 30px;
    }
    .topbar a:focus-visible,
    .topbar button:focus-visible {
      outline: 2px solid var(--ink);
      outline-offset: 3px;
    }
    @media (max-width: 700px) {
      .mobile-version {
        display: block;
        margin-top: 24px;
        text-align: center;
      }
      .topbar-help {
        display: inline-flex;
      }
      .topbar {
        height: 60px;
        min-height: 60px;
        padding-block: 0;
        gap: 10px;
        border-bottom: 1px solid var(--line);
      }
      .header-context,
      app-notification-preview,
      .header-account,
      .topbar .desktop-add {
        display: none;
      }
      .header-reminders {
        display: inline-flex;
        width: 40px;
        padding: 0;
      }
      .mobile-admin-sign-out {
        display: inline-flex;
      }
      .header-reminders span {
        display: none;
      }
      .mobile-brand {
        font-size: 20px;
      }
    }
    .mobile-brand .mobile-admin-brand {
      color: inherit;
    }
    .mobile-admin-brand small {
      display: block;
      max-width: 140px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 10px;
      font-weight: 400;
      letter-spacing: 0;
      color: var(--muted);
      margin-top: 3px;
    }
  `,
  template: ` <div class="app-shell">
    <aside class="sidebar">
      <a class="brand" [routerLink]="auth.homeUrl()"
        ><img src="/icon.svg" alt="" />SettleUply<span aria-hidden="true">®</span></a
      >
      <nav aria-label="Main navigation">
        <p class="sidebar-caption">{{ auth.isAdmin() ? 'Administration' : 'Workspace' }}</p>
        <ul>
          @for (link of sidebarLinks(); track link.path) {
            <li>
              <a
                [routerLink]="link.path"
                routerLinkActive="active"
                ariaCurrentWhenActive="page"
                [routerLinkActiveOptions]="{ exact: auth.isAdmin() }"
              >
                <span class="sidebar-icon" aria-hidden="true">{{ link.icon }}</span
                >{{ link.label }}
              </a>
            </li>
          }
        </ul>
        <ul class="sidebar-utilities">
          @if (!auth.isAdmin()) {
            <li>
              <a routerLink="/reminders" routerLinkActive="active" ariaCurrentWhenActive="page">
                <span class="sidebar-icon" aria-hidden="true">◷</span>Reminders
              </a>
            </li>
          }
          <li>
            <a routerLink="/faq"
              ><span class="sidebar-icon" aria-hidden="true">?</span>Help & FAQs</a
            >
          </li>
        </ul>
      </nav>
      <footer class="sidebar-footer">
        @if (auth.isAdmin()) {
          <div class="sidebar-user">
            <span class="avatar" aria-hidden="true">{{ auth.user()?.name?.slice(0, 1) }}</span>
            <span class="sidebar-user-copy">
              <strong [attr.title]="auth.user()?.name">{{ auth.user()?.name }}</strong>
              <small>Administrator</small>
            </span>
          </div>
        } @else {
          <a
            routerLink="/profile"
            routerLinkActive="active"
            ariaCurrentWhenActive="page"
            class="sidebar-user"
          >
            <span class="avatar" aria-hidden="true">{{ auth.user()?.name?.slice(0, 1) }}</span>
            <span class="sidebar-user-copy">
              <strong [attr.title]="auth.user()?.name">{{ auth.user()?.name }}</strong>
              <small>Profile & settings</small>
            </span>
            <span class="sidebar-user-arrow" aria-hidden="true">›</span>
          </a>
        }
        <app-version />
      </footer>
    </aside>
    <div class="workspace">
      <header class="topbar">
        <a class="mobile-brand" [routerLink]="auth.homeUrl()">
          <img src="/icon.svg" alt="" />
          @if (auth.isAdmin()) {
            <span class="mobile-admin-brand"
              >SettleUply<small>{{ auth.user()?.name }} · Admin</small></span
            >
          } @else {
            SettleUply
          }
        </a>
        <a
          routerLink="/faq"
          class="icon-button topbar-help"
          aria-label="Help and FAQs"
          title="Help and FAQs"
          >?</a
        >
        <div class="header-context">
          <strong>{{ headerTitle }}</strong>
          <small>{{ auth.isAdmin() ? 'Administrator space' : 'Your personal space' }}</small>
        </div>
        <div class="header-actions">
          @if (!auth.isAdmin()) {
            <a
              routerLink="/reminders"
              class="header-action header-reminders header-utility"
              aria-label="Reminders"
              title="Reminders"
              routerLinkActive="active"
              ariaCurrentWhenActive="page"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="8" />
                <path d="M12 8v4l3 2" />
              </svg>
              <span>Reminders</span>
            </a>
            <app-notification-preview />
            <button
              class="primary desktop-add"
              aria-haspopup="dialog"
              [attr.aria-expanded]="actions()"
              (click)="actions.set(true)"
            >
              <span class="add-symbol" aria-hidden="true">+</span>Add new
            </button>
          }
          <details
            #account
            class="header-account"
            (focusout)="closeAccountOnBlur($event, account)"
            (keydown.escape)="accountToggle.focus(); account.open = false"
          >
            <summary
              #accountToggle
              class="header-action account-trigger"
              aria-label="Account options"
            >
              <span class="avatar" aria-hidden="true">{{ auth.user()?.name?.slice(0, 1) }}</span>
              <span class="account-label">{{ auth.user()?.name || 'Account' }}</span>
              <span aria-hidden="true">⌄</span>
            </summary>
            <div class="account-panel">
              @if (!auth.isAdmin()) {
                <a routerLink="/profile" (click)="account.open = false">Profile &amp; settings</a>
              }
              <a routerLink="/faq" (click)="account.open = false">Help &amp; FAQs</a>
              <button type="button" [disabled]="signingOut()" (click)="logout()">
                {{ signingOut() ? 'Signing out…' : 'Sign out' }}
              </button>
            </div>
          </details>
          @if (auth.isAdmin()) {
            <button
              type="button"
              class="header-action mobile-admin-sign-out"
              [disabled]="signingOut()"
              (click)="logout()"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M10 17v2H5V5h5v2m4 1 4 4-4 4m4-4H9" />
              </svg>
              {{ signingOut() ? 'Signing out…' : 'Sign out' }}
            </button>
          }
        </div>
      </header>
      <main id="main" tabindex="-1">
        <router-outlet />
        <app-version class="mobile-version" />
      </main>
      <footer class="desktop-footer">
        SettleUply
        <span>{{
          auth.isAdmin() ? 'Account administration' : 'Keep money simple. Keep people close.'
        }}</span>
      </footer>
    </div>
    <nav class="bottom-nav" aria-label="Mobile navigation">
      @for (link of links(); track link.path) {
        <a
          [routerLink]="link.path"
          routerLinkActive="active"
          ariaCurrentWhenActive="page"
          [routerLinkActiveOptions]="{ exact: auth.isAdmin() }"
          ><span>{{ link.icon }}</span
          >{{ link.mobile }}</a
        >
      }
    </nav>
    @if (!auth.isAdmin()) {
      <button class="fab" aria-label="Add a financial record" (click)="actions.set(true)">+</button>
    }
    @if (!auth.isAdmin() && actions()) {
      <div class="modal-backdrop" (click)="actions.set(false)">
        <section
          class="action-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="Add new"
          (click)="$event.stopPropagation()"
          (keydown.escape)="actions.set(false)"
        >
          <div class="section-heading">
            <h2>What’s happening?</h2>
            <button class="icon-button" aria-label="Close" (click)="actions.set(false)">×</button>
          </div>
          @if (actionError()) {
            <p class="form-error padded" role="alert">{{ actionError() }}</p>
          }
          @if (openingAction()) {
            <p class="padded muted" role="status">Opening {{ openingAction() }}…</p>
          }
          @for (action of quickActions; track action.label) {
            <a
              class="action-option"
              [attr.href]="actionUrl(action)"
              [attr.aria-disabled]="openingAction() ? true : null"
              (click)="openAction($event, action)"
              ><span>{{ action.icon }}</span>
              <div>
                <strong>{{ action.label }}</strong
                ><small>{{ action.hint }}</small>
              </div>
              <span>↗</span></a
            >
          }
        </section>
      </div>
    }
  </div>`,
})
export class Shell {
  auth = inject(Auth);
  actions = signal(false);
  openingAction = signal('');
  actionError = signal('');
  private router = inject(Router);

  closeAccountOnBlur(event: FocusEvent, account: HTMLDetailsElement) {
    if (!(event.relatedTarget instanceof Node) || !account.contains(event.relatedTarget)) {
      account.open = false;
    }
  }

  get headerTitle(): string {
    const path = (this.router.url || '').split('?')[0];
    const entries = [
      ...this.links(),
      { path: '/reminders', label: 'Reminders' },
      { path: '/notifications', label: 'Notifications' },
      { path: '/transactions', label: 'Transactions' },
      { path: '/settlements', label: 'Settlements' },
    ];
    return (
      entries
        .sort((a, b) => b.path.length - a.path.length)
        .find((link) => path === link.path || path.startsWith(link.path + '/'))?.label ||
      (this.auth.isAdmin() ? 'Admin overview' : 'Overview')
    );
  }

  actionUrl(action: { path: string; query: object }) {
    return this.router.serializeUrl(
      this.router.createUrlTree([action.path], { queryParams: action.query }),
    );
  }

  async openAction(event: MouseEvent, action: { label: string; path: string; query: object }) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    // Handle normal clicks ourselves so the menu stays visible until navigation succeeds.
    event.preventDefault();
    if (this.openingAction()) return false;
    this.openingAction.set(action.label);
    this.actionError.set('');
    try {
      const opened = await this.router.navigate([action.path], { queryParams: action.query });
      if (opened) this.actions.set(false);
      else this.actionError.set('The page could not open. Please try again.');
    } catch {
      this.actionError.set('The page could not load. Please try again.');
    } finally {
      this.openingAction.set('');
    }
    return false;
  }
  signingOut = signal(false);
  private preferences = inject(Preferences);
  links = computed(() =>
    this.auth.isAdmin()
      ? [
          { path: '/admin', label: 'Admin overview', mobile: 'Overview', icon: '▦' },
          { path: '/admin/users', label: 'Users', mobile: 'Users', icon: '♧' },
          {
            path: '/admin/users/pending',
            label: 'Pending registrations',
            mobile: 'Pending',
            icon: '◷',
          },
        ]
      : [
          { path: '/dashboard', label: 'Overview', mobile: 'Home', icon: '⌂' },
          { path: '/people', label: 'People', mobile: 'People', icon: '♧' },
          { path: '/groups', label: 'Groups', mobile: 'Groups', icon: '◎' },
          { path: '/activity', label: 'Activity', mobile: 'Activity', icon: '↔' },
          { path: '/profile', label: 'Profile & settings', mobile: 'Profile', icon: '◉' },
        ],
  );
  protected readonly sidebarLinks = computed(() =>
    this.links().filter((link) => link.path !== '/profile'),
  );
  quickActions = [
    {
      label: 'Personal expense',
      hint: 'Something you spent',
      icon: '−',
      path: '/transactions/new',
      query: { type: 'PERSONAL_EXPENSE' },
    },
    {
      label: 'Give money',
      hint: 'Someone owes you',
      icon: '↗',
      path: '/transactions/new',
      query: { type: 'MONEY_LENT' },
    },
    {
      label: 'Borrow money',
      hint: 'You owe someone',
      icon: '↙',
      path: '/transactions/new',
      query: { type: 'MONEY_BORROWED' },
    },
    {
      label: 'Add settlement',
      hint: 'Record a repayment',
      icon: '✓',
      path: '/settlements/new',
      query: {},
    },
    {
      label: 'Group expense',
      hint: 'Share a cost together',
      icon: '◎',
      path: '/groups',
      query: { addExpense: 'true' },
    },
  ];
  constructor() {
    if (!this.auth.isAdmin()) void this.preferences.load().catch(() => {});
  }
  async logout() {
    if (this.signingOut()) return;
    this.signingOut.set(true);
    try {
      await this.auth.logout();
    } catch {
      // Auth.logout clears the local session and redirects even if the server is unavailable.
    } finally {
      this.signingOut.set(false);
    }
  }
}
