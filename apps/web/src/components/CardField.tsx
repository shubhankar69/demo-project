import { TextField } from './TextField';

export interface CardFieldProps {
  value: string;
  onChange(value: string): void;
  error?: string;
  disabled?: boolean;
}

/**
 * The card field.
 *
 * The raw number is exchanged for an opaque token before anything is sent,
 * so it never leaves the browser as a number. The hint says so, because a
 * card field that does not store anything is worth explaining.
 */
export function CardField({ value, onChange, error, disabled }: CardFieldProps) {
  return (
    <TextField
      label="Card number"
      value={value}
      onChange={onChange}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder="4242 4242 4242 4242"
      required
      disabled={disabled}
      error={error}
      hint="Test card 4242 4242 4242 4242 succeeds. The number is exchanged for a token before it is sent."
    />
  );
}
