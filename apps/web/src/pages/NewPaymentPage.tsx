import { PaymentForm } from '../components/PaymentForm';

/** The screen where a payment is taken. */
export function NewPaymentPage() {
  return (
    <div className="page">
      <h1 className="page__heading">New payment</h1>
      <PaymentForm />
    </div>
  );
}
