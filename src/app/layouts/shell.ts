import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Auth } from '../core/auth';
import { Preferences } from '../core/preferences';

@Component({
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  styles: `
    .topbar {
      height: 68px;
      gap: 12px;
    }
    .header-context {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
      margin-right: auto;
    }
    .header-context strong {
      font-size: 14px;
      font-weight: 650;
    }
    .header-context small {
      font-size: 11px;
      color: var(--muted);
    }
    .header-reminders {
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
    }
    .header-reminders:hover {
      background: #edf3e5;
    }
    .header-reminders svg {
      width: 18px;
      height: 18px;
      flex-shrink: 0;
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
      .topbar {
        height: 60px;
        gap: 10px;
        border-bottom: 1px solid var(--line);
      }
      .header-context,
      .topbar .desktop-add {
        display: none;
      }
      .header-reminders {
        width: 40px;
        padding: 0;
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
        ><img src="/icon.svg" alt="" />SettleUply<span>®</span></a
      ><span class="eyebrow nav-caption">{{
        auth.isAdmin() ? 'ADMINISTRATOR SPACE' : 'YOUR MONEY, IN BALANCE'
      }}</span>
      <nav aria-label="Main navigation">
        <a routerLink="/faq"><span>?</span>Help & FAQs</a>
        @for (link of links(); track link.path) {
          <a
            [routerLink]="link.path"
            routerLinkActive="active"
            [routerLinkActiveOptions]="{ exact: auth.isAdmin() }"
            ><span>{{ link.icon }}</span
            >{{ link.label }}</a
          >
        }
        @if (!auth.isAdmin()) {
          <a routerLink="/reminders" routerLinkActive="active"><span>◷</span>Reminders</a>
        }
      </nav>
      <div class="sidebar-note">
        @if (auth.isAdmin()) {
          <span>Review accounts.<br />Manage access.</span>
          <p>Welcome new users.<br />Keep account access up to date.</p>
        } @else {
          <span>Little records.<br />Clearer relationships.</span>
          <p>Keep track today.<br />Settle up with confidence.</p>
        }
      </div>
      @if (auth.isAdmin()) {
        <div class="sidebar-user">
          <span class="avatar">{{ auth.user()?.name?.slice(0, 1) }}</span>
          <span
            ><strong>{{ auth.user()?.name }}</strong
            ><small>Administrator</small></span
          >
        </div>
      } @else {
        <a routerLink="/profile" class="sidebar-user"
          ><span class="avatar">{{ auth.user()?.name?.slice(0, 1) }}</span
          ><span
            ><strong>{{ auth.user()?.name }}</strong
            ><small>Your personal space</small></span
          ></a
        >
      }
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
        <a routerLink="/faq" class="icon-button" aria-label="Help and FAQs" title="Help and FAQs"
          >?</a
        >
        @if (auth.isAdmin()) {
          <div class="header-context">
            <strong>{{ headerTitle }}</strong
            ><small>Administrator space</small>
          </div>
          <button class="secondary" [disabled]="signingOut()" (click)="logout()">
            {{ signingOut() ? 'Signing out…' : 'Sign out' }}
          </button>
        } @else {
          <div class="header-context">
            <strong>{{ headerTitle }}</strong
            ><small>Your personal space</small>
          </div>
          <a
            routerLink="/reminders"
            class="header-reminders"
            aria-label="Reminders"
            title="Reminders"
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
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
              <path d="M10 21h4" />
            </svg>
            <span>Reminders</span>
          </a>
          <button
            class="primary desktop-add"
            aria-haspopup="dialog"
            [attr.aria-expanded]="actions()"
            (click)="actions.set(true)"
          >
            <span class="add-symbol" aria-hidden="true">+</span>Add new
          </button>
        }
      </header>
      <main id="main"><router-outlet /></main>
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

  get headerTitle(): string {
    const path = (this.router.url || '').split('?')[0];
    const entries = [
      ...this.links(),
      { path: '/reminders', label: 'Reminders' },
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
