import { Component, inject, signal, OnDestroy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { SharedLedgerApi, ShareInfo, Statement } from '../core/shared-ledger';
import { errorMessage } from '../core/api';
import { MoneyPipe, PaginationComponent, BalancesComponent, PrettyPipe } from '../shared/ui';

@Component({
  standalone: true,
  providers: [SharedLedgerApi],
  imports: [FormsModule, MoneyPipe, PaginationComponent, BalancesComponent, PrettyPipe],
  styles: `
    :host {
      display: block;
      min-height: 100vh;
      padding: 24px 16px;
    }
    main {
      max-width: 840px;
      margin: auto;
    }
    header {
      margin-bottom: 24px;
      color: var(--green);
      font-size: 24px;
      font-weight: 700;
    }
    .verification {
      max-width: 440px;
      margin: 30px auto;
      padding: 24px;
    }
    h1 {
      font-size: 26px;
      letter-spacing: -0.5px;
    }
    .entry {
      padding: 16px;
      border-bottom: 1px solid var(--line);
      display: flex;
      gap: 14px;
      justify-content: space-between;
      flex-wrap: wrap;
    }
    .entry p {
      margin: 4px 0;
    }
    .amount {
      overflow-wrap: anywhere;
    }
    .balance-grid {
      margin-top: 20px;
    }
    @media (max-width: 600px) {
      .balance-grid {
        grid-template-columns: 1fr;
      }
      .verification {
        padding: 18px;
      }
    }
  `,
  template: `<main id="main">
    <header>SettleUply <small>Secure statement</small></header>
    @if (busy()) {
      <p role="status">Please wait…</p>
    }
    @if (error()) {
      <p class="form-error" role="alert">{{ error() }}</p>
    }
    @if (blocked()) {
      <p>Ask the sender for a new reminder link.</p>
    }
    @if (!blocked() && !info() && !busy()) {
      <button class="secondary" (click)="loadInfo()">Try again</button>
    }
    @if (info(); as info) {
      @if (!blocked() && !verified()) {
        <section class="panel verification">
          <h1>Secure transaction history</h1>
          <p>A transaction statement has been shared with you. Verify your email to view it.</p>
          <p>
            <strong>{{ info.recipient }}</strong>
          </p>
          @if (!codeSent()) {
            <button class="primary" [disabled]="busy()" (click)="requestCode()">Send OTP</button>
          } @else {
            <form (ngSubmit)="verify()">
              <label
                >Six-digit verification code<input
                  name="otp"
                  [(ngModel)]="otp"
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  maxlength="6"
                  pattern="[0-9]{6}"
                  required
              /></label>
              <button class="primary" [disabled]="busy() || !validOtp()">Verify email</button>
            </form>
            <button
              class="text-button"
              [disabled]="busy() || cooldown() > 0"
              (click)="requestCode()"
            >
              {{ cooldown() > 0 ? 'Resend in ' + cooldown() + ' seconds' : 'Resend OTP' }}
            </button>
          }
          <p class="muted">Only this statement will be available. No account is required.</p>
        </section>
      }
    }
    @if (verified() && !blocked()) {
      @if (statement(); as s) {
        <h1>{{ s.sender_name }} ↔ {{ s.recipient_name }}</h1>
        <p>Read-only statement · Balances are shown from {{ s.recipient_name }}’s perspective.</p>
        <div class="balance-grid two">
          <app-balances label="YOU’LL PAY" [values]="s.payables" tone="payable" />
          <app-balances label="YOU’LL RECEIVE" [values]="s.receivables" tone="receivable" />
        </div>
        <section class="panel">
          <div class="section-heading"><h2>Transaction history</h2></div>
          @for (entry of s.history.items; track $index) {
            <article class="entry">
              <div>
                <small>{{ entry.date }} · {{ entry.kind }}</small>
                <p>{{ entry.purpose }}</p>
                <small>{{ entry.status | pretty }}</small>
                @if (entry.due_date) {
                  <p class="muted">Due {{ entry.due_date }}</p>
                }
              </div>
              <div class="amount">
                <strong>{{ entry.amount | money: entry.currency }}</strong>
                @if (entry.remaining_amount !== null) {
                  <p class="muted">
                    Loan remaining: {{ entry.remaining_amount | money: entry.currency }}
                  </p>
                }
              </div>
            </article>
          } @empty {
            <p class="padded">No shared transactions yet.</p>
          }
          <p class="padded muted">
            {{ s.history.total }} entries · Page {{ s.history.page }} of
            {{ s.history.total_pages || 1 }}
          </p>
          <app-pagination
            [page]="s.history.page"
            [totalPages]="s.history.total_pages"
            (change)="loadLedger($event)"
          />
        </section>
      }
      @if (error() && !busy()) {
        <button class="secondary" (click)="loadLedger()">Retry history</button>
      }
      <button class="secondary" (click)="endSession()">Close statement</button>
    }
  </main>`,
})
export class SharedLedgerPage implements OnDestroy {
  private api = inject(SharedLedgerApi);
  private route = inject(ActivatedRoute);
  token = this.route.snapshot.paramMap.get('token') || '';
  info = signal<ShareInfo | null>(null);
  statement = signal<Statement | null>(null);
  busy = signal(false);
  error = signal('');
  blocked = signal(false);
  codeSent = signal(false);
  verified = signal(false);
  cooldown = signal(0);
  otp = '';
  private generation = 0;
  private destroyed = false;
  private timer?: ReturnType<typeof setInterval>;
  private expires?: ReturnType<typeof setTimeout>;
  constructor() {
    void this.loadInfo();
  }
  ngOnDestroy() {
    this.destroyed = true;
    this.generation++;
    clearInterval(this.timer);
    clearTimeout(this.expires);
    this.api.clear();
  }
  validOtp() {
    return /^\d{6}$/.test(this.otp);
  }
  private failure(e: unknown) {
    if (this.destroyed) return;
    this.error.set(errorMessage(e));
    if (e instanceof HttpErrorResponse && [404, 410].includes(e.status)) {
      this.blocked.set(true);
      this.endSession();
    } else if (e instanceof HttpErrorResponse && e.status === 401) this.endSession();
  }
  async loadInfo() {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      this.info.set(await this.api.info(this.token));
    } catch (e) {
      this.failure(e);
    } finally {
      this.busy.set(false);
    }
  }
  async requestCode() {
    if (this.busy() || this.cooldown() || this.blocked()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const result = await this.api.request(this.token);
      this.otp = '';
      this.codeSent.set(true);
      this.cooldown.set(result.resend_after);
      clearInterval(this.timer);
      const until = Date.now() + result.resend_after * 1000;
      this.timer = setInterval(() => {
        this.cooldown.set(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
        if (!this.cooldown()) clearInterval(this.timer);
      }, 1000);
    } catch (e) {
      this.failure(e);
    } finally {
      this.busy.set(false);
    }
  }
  async verify() {
    if (this.busy() || !this.validOtp() || this.blocked()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const expires = await this.api.verify(this.token, this.otp);
      if (this.destroyed) return;
      this.otp = '';
      this.verified.set(true);
      clearTimeout(this.expires);
      this.expires = setTimeout(
        () => {
          this.endSession();
          this.error.set('Your statement session expired. Verify your email again.');
        },
        Math.max(0, Date.parse(expires) - Date.now()),
      );
    } catch (e) {
      this.failure(e);
    } finally {
      this.busy.set(false);
    }
    if (this.verified()) await this.loadLedger();
  }
  async loadLedger(page = 1) {
    if (this.busy() || !this.verified()) return;
    this.busy.set(true);
    this.error.set('');
    const generation = this.generation;
    try {
      const statement = await this.api.ledger(page);
      if (generation === this.generation && this.verified() && !this.destroyed)
        this.statement.set(statement);
    } catch (e) {
      this.failure(e);
    } finally {
      this.busy.set(false);
    }
  }
  endSession() {
    this.generation++;
    clearTimeout(this.expires);
    this.api.clear();
    this.verified.set(false);
    this.statement.set(null);
    this.codeSent.set(false);
    this.otp = '';
  }
}
