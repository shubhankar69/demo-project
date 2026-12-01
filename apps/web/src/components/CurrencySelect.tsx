import { useId } from 'react';

import { CURRENCIES } from '../api/money';

export interface CurrencySelectProps {
  value: string;
  onChange(value: string): void;
  disabled?: boolean;
  error?: string;
  label?: string;
}

/** The currency picker. The demo supports three currencies. */
export function CurrencySelect({
  value,
  onChange,
  disabled,
  error,
  label = 'Currency',
}: CurrencySelectProps) {
  const fieldId = useId();
  const messageId = `${fieldId}-message`;

  return (
    <div className="field">
      <label className="field__label" htmlFor={fieldId}>
        {label}
        <span aria-hidden="true"> *</span>
      </label>

      <select
        id={fieldId}
        className="field__input"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        required
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? messageId : undefined}
      >
        {CURRENCIES.map((currency) => (
          <option key={currency} value={currency}>
            {currency}
          </option>
        ))}
      </select>

      {error ? (
        <p className="field__error" id={messageId}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
