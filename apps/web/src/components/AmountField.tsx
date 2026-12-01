import { AMOUNT_MESSAGES } from '../api/money';
import type { AmountParse } from '../api/money';

import { TextField } from './TextField';

export interface AmountFieldProps {
  value: string;
  onChange(value: string): void;
  /** The result of parsing the value, if it has been parsed. */
  parsed?: AmountParse | null;
  disabled?: boolean;
  label?: string;
}

/**
 * The amount field.
 *
 * The value is text, and it is parsed into integer minor units before it is
 * sent. Two decimal places at most, because a currency has two.
 */
export function AmountField({
  value,
  onChange,
  parsed,
  disabled,
  label = 'Amount',
}: AmountFieldProps) {
  const error = parsed?.error ? AMOUNT_MESSAGES[parsed.error] : undefined;

  return (
    <TextField
      label={label}
      value={value}
      onChange={onChange}
      type="text"
      inputMode="decimal"
      placeholder="25.99"
      autoComplete="off"
      required
      disabled={disabled}
      error={error}
      hint="In major units, for example 25.99."
    />
  );
}
