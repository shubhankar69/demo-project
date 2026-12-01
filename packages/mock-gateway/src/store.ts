/**
 * The double's memory.
 *
 * A real gateway keeps this in a database. This one keeps it in a map, which
 * is enough for a demo and disappears when the process stops.
 */
import { CardProfile } from './cards';

export interface TokenRecord {
  id: string;
  brand: string;
  last4: string;
  cardNumber: string;
}

export interface IntentRecord {
  id: string;
  status: 'succeeded' | 'failed';
  amount: number;
  currency: string;
  last4: string;
  brand: string;
  failureCode?: string;
}

interface KeyedIntent {
  fingerprint: string;
  intentId: string;
}

export class Store {
  private readonly tokens = new Map<string, TokenRecord>();
  private readonly intents = new Map<string, IntentRecord>();
  private readonly byIdempotencyKey = new Map<string, KeyedIntent>();
  private tokenCounter = 0;
  private intentCounter = 0;

  /** Exchanges a card number for an opaque token. */
  tokenise(cardNumber: string, brand: string): TokenRecord {
    this.tokenCounter += 1;
    const record: TokenRecord = {
      id: `tok_mock_${String(this.tokenCounter).padStart(4, '0')}`,
      brand,
      last4: cardNumber.slice(-4),
      cardNumber,
    };

    this.tokens.set(record.id, record);
    return record;
  }

  findToken(id: string): TokenRecord | null {
    return this.tokens.get(id) ?? null;
  }

  /** Looks up what a previous call with this key produced. */
  findByIdempotencyKey(key: string, fingerprint: string): IntentRecord | null | 'mismatch' {
    const existing = this.byIdempotencyKey.get(key);
    if (!existing) return null;

    if (existing.fingerprint !== fingerprint) return 'mismatch';
    return this.intents.get(existing.intentId) ?? null;
  }

  /** Records a new intent and remembers which key produced it. */
  createIntent(
    idempotencyKey: string,
    fingerprint: string,
    amount: number,
    currency: string,
    token: TokenRecord,
    profile: CardProfile,
  ): IntentRecord {
    this.intentCounter += 1;

    const intent: IntentRecord = {
      id: `pi_mock_${String(this.intentCounter).padStart(4, '0')}`,
      status: profile.outcome === 'succeeded' ? 'succeeded' : 'failed',
      amount,
      currency,
      last4: token.last4,
      brand: profile.brand,
    };

    if (profile.failureCode) {
      intent.failureCode = profile.failureCode;
    }

    this.intents.set(intent.id, intent);
    this.byIdempotencyKey.set(idempotencyKey, { fingerprint, intentId: intent.id });
    return intent;
  }

  findIntent(id: string): IntentRecord | null {
    return this.intents.get(id) ?? null;
  }
}
