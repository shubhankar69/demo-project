import { useId } from 'react';

export interface TextFieldProps {
  label: string;
  value: string;
  onChange(value: string): void;
  type?: 'text' | 'email' | 'password';
  autoComplete?: string;
  /** The validation message for this field, if it has one. */
  error?: string;
  /** A hint shown under the field. */
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  inputMode?: 'text' | 'numeric' | 'decimal' | 'email';
  placeholder?: string;
  /** The id of the field. One is made up when it is not given. */
  id?: string;
}

/**
 * A labelled text field.
 *
 * Every field has a visible label bound with `htmlFor` and a matching `id`.
 * A field that fails validation gets `aria-invalid` and its message linked
 * with `aria-describedby`, so a screen reader reads the label, the value and
 * the reason together.
 */
export function TextField({
  label,
  value,
  onChange,
  type = 'text',
  autoComplete,
  error,
  hint,
  required,
  disabled,
  inputMode,
  placeholder,
  id,
}: TextFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const messageId = `${fieldId}-message`;

  const describedBy = [hint ? `${fieldId}-hint` : null, error ? messageId : null]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="field">
      <label className="field__label" htmlFor={fieldId}>
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>

      <input
        id={fieldId}
        className="field__input"
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        inputMode={inputMode}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy || undefined}
      />

      {hint ? (
        <p className="field__hint" id={`${fieldId}-hint`}>
          {hint}
        </p>
      ) : null}

      {error ? (
        <p className="field__error" id={messageId}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
