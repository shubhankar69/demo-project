/**
 * The cards this double knows about, and what it does with each one.
 *
 * A real gateway decides the outcome from the card network. This double
 * decides it from the card number, so the demo is repeatable: the same card
 * always behaves the same way.
 */
export type CardOutcome = 'succeeded' | 'declined' | 'expired';

export interface CardProfile {
  outcome: CardOutcome;
  brand: string;
  failureCode?: string;
  failureMessage?: string;
}

const CARDS: Record<string, CardProfile> = {
  '4242424242424242': {
    outcome: 'succeeded',
    brand: 'visa',
  },
  '4000000000000002': {
    outcome: 'declined',
    brand: 'mastercard',
    failureCode: 'card_declined',
    failureMessage: 'The card was declined.',
  },
  '4000000000000069': {
    outcome: 'expired',
    brand: 'visa',
    failureCode: 'expired_card',
    failureMessage: 'The card has expired.',
  },
};

/** The outcome for a card number, or null when the double does not know it. */
export function profileFor(cardNumber: string): CardProfile | null {
  return CARDS[cardNumber] ?? null;
}

/** The cards a caller may use, for the error message and for the docs. */
export function knownCards(): string[] {
  return Object.keys(CARDS);
}
