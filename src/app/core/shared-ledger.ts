import { Injectable, inject } from '@angular/core';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from './environment';
import { Balances, Envelope, Page } from './models';

export interface StatementEntry {
  date: string;
  kind: string;
  purpose: string;
  amount: string;
  currency: string;
  status: string;
  due_date: string | null;
  remaining_amount: string | null;
}
export interface Statement {
  sender_name: string;
  recipient_name: string;
  receivables: Balances;
  payables: Balances;
  due_dates?: Record<string, string>;
  history: Page<StatementEntry>;
}
export interface ShareInfo {
  valid: boolean;
  recipient: string;
  expires_at: string;
}
export interface ShareStatus {
  id: number;
  recipient: string;
  created_at: string;
  expires_at: string;
  status: string;
  delivery_status: string;
}
export interface ReminderPreview {
  recipient: string;
  expires_hours: number;
  statement: Statement;
}

@Injectable()
export class SharedLedgerApi {
  // Dedicated client bypasses user auth/refresh interceptors. Token lives only in this page's memory.
  private http = new HttpClient(inject(HttpBackend));
  private base = environment.API_BASE_URL + '/public/ledger-share';
  private readToken = '';
  private version = 0;
  clear() {
    this.version++;
    this.readToken = '';
  }
  async info(token: string) {
    return (
      await firstValueFrom(this.http.post<Envelope<ShareInfo>>(this.base + '/info', { token }))
    ).data;
  }
  async request(token: string) {
    return (
      await firstValueFrom(
        this.http.post<Envelope<{ resend_after: number; expires_in: number }>>(
          this.base + '/request-otp',
          { token },
        ),
      )
    ).data;
  }
  async verify(token: string, otp: string) {
    const version = this.version;
    const result = (
      await firstValueFrom(
        this.http.post<Envelope<{ access_token: string; expires_at: string }>>(
          this.base + '/verify-otp',
          { token, otp },
        ),
      )
    ).data;
    if (version !== this.version) throw new Error('Statement verification was cancelled.');
    this.readToken = result.access_token;
    return result.expires_at;
  }
  async ledger(page = 1) {
    return (
      await firstValueFrom(
        this.http.get<Envelope<Statement>>(this.base + '/ledger', {
          headers: { Authorization: 'Bearer ' + this.readToken },
          params: { page, page_size: 20 },
        }),
      )
    ).data;
  }
}
