import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

const questions = [
  {
    category: 'Getting started',
    question: 'What can I track with SettleUply?',
    answer:
      'Keep records of money you lend or borrow, personal expenses, repayments, and shared group expenses. Your dashboard shows receivables, payables, and recent activity.',
  },
  {
    category: 'Getting started',
    question: 'Why is my account awaiting approval?',
    answer:
      'After registration, verify your email using the code sent to your inbox. An administrator must then approve your account before you can sign in.',
  },
  {
    category: 'Getting started',
    question: 'Do I need an OTP every time I sign in?',
    answer:
      'Your administrator sets your sign-in method. With password + email OTP, enter your password and then the code sent to your email. With password-only login, a valid password signs you in directly.',
  },
  {
    category: 'Getting started',
    question: 'What if I forget my password?',
    answer:
      'Choose “Forgot password?” on the sign-in page. Request a reset code using your email, then enter that code and a new password.',
  },
  {
    category: 'People & money',
    question: 'Does a person I add need an account?',
    answer:
      'No. You can add someone to Your people and keep their transaction history without them having a SettleUply account. Email and phone are optional contact details.',
  },
  {
    category: 'People & money',
    question: 'What are the defaults for a new person?',
    answer:
      'The Add Person form starts with India’s country code (+91) and Indian rupees (INR). You can change either before saving. Existing contacts keep their saved details.',
  },
  {
    category: 'People & money',
    question: 'What do receivable, payable, and net balance mean?',
    answer:
      'Receivable is money owed to you. Payable is money you owe. Net balance is the difference between them for each currency. Different currencies are shown separately.',
  },
  {
    category: 'People & money',
    question: 'How do I record a repayment?',
    answer:
      'Use Receive repayment for money paid back to you, or Pay repayment for money you paid back. Choose the person and eligible loan, then enter the amount and repayment date. A partial repayment reduces the outstanding balance.',
  },
  {
    category: 'People & money',
    question: 'Does recording a repayment transfer money?',
    answer:
      'No. SettleUply records your repayment. Complete the actual payment separately, then record it here to keep your balances up to date.',
  },
  {
    category: 'People & money',
    question: 'Can I edit or delete a transaction?',
    answer:
      'Open the transaction and choose Edit record to update its details. To remove a record, use its delete action and confirm. Transactions with repayments cannot be deleted.',
  },
  {
    category: 'People & money',
    question: 'How do I change my default currency?',
    answer:
      'Open Profile & settings and update your default currency. Check the currency selected when creating a transaction. Changing your default does not convert existing records or combine balances in different currencies.',
  },
  {
    category: 'Reminders & sharing',
    question: 'Where do I manage email and SMS notifications?',
    answer:
      'Open Profile & settings to choose notification preferences for transactions, due reminders, settlements, and group activity. Individual transactions can override the defaults. Use Notification history to review delivery status.',
  },
  {
    category: 'Reminders & sharing',
    question: 'Why did a notification not arrive?',
    answer:
      'Check the recipient’s contact details and whether the relevant notification is enabled. Review Notification history for delivery status and any error. For email, also check spam or junk folders.',
  },
  {
    category: 'Groups',
    question: 'How do group expenses work?',
    answer:
      'Create a group, add its members, and record an expense with its payer and split details. The group keeps the expense and each member’s share together.',
  },
  {
    category: 'Reminders & sharing',
    question: 'How can I remind someone about an outstanding amount?',
    answer:
      'Open the person’s details and use the reminder option. Review the recipient email and message before sending. You can also manage scheduled reminders from the Reminders page.',
  },
  {
    category: 'Reminders & sharing',
    question: 'How does a shared statement work?',
    answer:
      'A shared statement link shows limited information until the recipient verifies their email with an OTP. After verification, they can view the shared history. The statement is read-only.',
  },
  {
    category: 'Reminders & sharing',
    question: 'Why can’t I open a shared statement?',
    answer:
      'The link may have expired or been revoked, or your viewing session may have expired. Try verifying again when offered, or ask the person who sent the statement for a new link.',
  },
];

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink],
  styleUrl: './faq.scss',
  template: `<main class="faq-page">
    <header class="faq-top">
      <a class="brand" routerLink="/"><img src="/icon.svg" alt="" />SettleUply</a
      ><a class="button secondary" routerLink="/">Open app →</a>
    </header>
    <section class="faq-intro">
      <span class="eyebrow">A LITTLE HELP, WHEN YOU NEED IT</span>
      <h1>Questions? Start here.</h1>
      <p>Find your way around accounts, balances, and shared expenses.</p>
      <label class="faq-search"
        >Search the FAQs<input
          type="search"
          [(ngModel)]="query"
          placeholder="Try ‘repayment’, ‘OTP’, or ‘currency’"
      /></label>
    </section>
    <div class="faq-layout">
      <nav aria-label="FAQ topics">
        <span class="eyebrow">BROWSE BY TOPIC</span>
        @for (topic of topics; track topic) {
          <button
            type="button"
            [class.selected]="category() === topic"
            [attr.aria-pressed]="category() === topic"
            (click)="category.set(topic)"
          >
            {{ topic }}
          </button>
        }
      </nav>
      <section aria-label="Frequently asked questions">
        <div class="faq-results">
          <h2>{{ category() === 'All topics' ? 'Frequently asked questions' : category() }}</h2>
          <span aria-live="polite">{{ filtered().length }} answers</span>
        </div>
        @for (item of filtered(); track item.question) {
          <details>
            <summary>{{ item.question }}</summary>
            <p>{{ item.answer }}</p>
          </details>
        } @empty {
          <div class="faq-empty">
            <h2>No matching answers</h2>
            <p>Try a different keyword or browse all topics.</p>
            <button class="secondary" (click)="reset()">Clear filters</button>
          </div>
        }
        <aside class="faq-help">
          <h2>Still need help?</h2>
          <p>
            Contact your SettleUply administrator for account access or questions not answered here.
            Include the page you were using, what you expected, and any error message. Never send
            your password or verification codes.
          </p>
          <a routerLink="/auth/login">Go to sign in →</a>
        </aside>
      </section>
    </div>
  </main>`,
})
export class FaqPage {
  query = signal('');
  category = signal('All topics');
  topics = ['All topics', ...new Set(questions.map((item) => item.category))];
  filtered = computed(() => {
    const query = this.query().trim().toLowerCase();
    return questions.filter(
      (item) =>
        (this.category() === 'All topics' || item.category === this.category()) &&
        `${item.question} ${item.answer} ${item.category}`.toLowerCase().includes(query),
    );
  });
  reset() {
    this.query.set('');
    this.category.set('All topics');
  }
}
