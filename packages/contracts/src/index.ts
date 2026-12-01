/**
 * Shared contracts for the payment aggregator demo.
 *
 * These are types and constants only — no runtime dependencies — so the same
 * definitions can be imported by the three NestJS services and by the React
 * web app. Request validation lives in each service, next to the DTO it
 * validates, so that this package stays free of decorators.
 */

/* ------------------------------------------------------------------ *
 * Customers
 * ------------------------------------------------------------------ */

/** Authorisation role carried in the `role` claim of an access token. */
export type UserRole = 'customer' | 'agent' | 'admin';

/** Account status. A suspended account cannot sign in. */
export type UserStatus = 'active' | 'suspended';

/** The public shape of a customer. */
export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
}

/** The compact shape returned inside a token response. */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

/** The identity behind a verified access token. */
export interface AuthVerifyResponse {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
}

/* ------------------------------------------------------------------ *
 * Errors
 * ------------------------------------------------------------------ */

export const ErrorCode = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  PAYMENT_DECLINED: 'PAYMENT_DECLINED',
  IDEMPOTENCY_KEY_REUSED: 'IDEMPOTENCY_KEY_REUSED',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  UPSTREAM_ERROR: 'UPSTREAM_ERROR',
  UPSTREAM_TIMEOUT: 'UPSTREAM_TIMEOUT',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/** The body of an error. */
export interface ApiError {
  code: ErrorCode | string;
  message: string;
  details?: Record<string, unknown>;
}

/** The envelope every failing response uses. */
export interface ErrorEnvelope {
  error: ApiError;
  requestId: string;
}

/* ------------------------------------------------------------------ *
 * Response envelope
 * ------------------------------------------------------------------ */

export interface ResponseMeta {
  requestId: string;
  durationMs: number;
}

export interface ServiceOutcome {
  ok: boolean;
  error?: ApiError;
}

/**
 * The shape of every successful response from the aggregator. The endpoint
 * payload lives under `data`; the internal services return plain payloads
 * and the aggregator is the only service that wraps a response.
 */
export interface AggregateEnvelope<T> {
  data: T;
  meta: ResponseMeta;
  partial: boolean;
  services: Record<string, ServiceOutcome>;
}

/* ------------------------------------------------------------------ *
 * Tokens
 * ------------------------------------------------------------------ */

/**
 * The claims carried by an access token. `sub` is the only identifier any
 * service should trust about who the caller is.
 */
export interface AccessTokenClaims {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  iat: number;
  exp: number;
  jti: string;
}

export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user?: AuthUser;
}

/* ------------------------------------------------------------------ *
 * Payments
 * ------------------------------------------------------------------ */

/** The state a transaction is in. */
export type TransactionStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED';

/** The kinds of event that appear in a transaction's trail. */
export type TransactionEventType =
  | 'payment_started'
  | 'payment_succeeded'
  | 'payment_failed'
  | 'payment_replayed';

/** The shape a transaction takes on the wire. */
export interface TransactionView {
  id: string;
  userId: string;
  amountCents: number;
  currency: string;
  status: TransactionStatus;
  cardBrand: string | null;
  cardLast4: string | null;
  description: string | null;
  gateway: string;
  gatewayRef: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The shape one entry of a transaction's trail takes on the wire. */
export interface TransactionEventView {
  id: string;
  transactionId?: string;
  type: TransactionEventType;
  payload: Record<string, unknown>;
  createdAt: string;
}

/** One page of transactions, newest first. */
export interface TransactionPage {
  items: TransactionView[];
  nextCursor: string | null;
}

/** The body of a payment request. */
export interface CreatePaymentRequest {
  amountCents: number;
  currency: string;
  cardToken: string;
  description?: string;
}

/** The answer to a payment request. */
export interface CreatePaymentResult {
  transaction: TransactionView;
  replayed: boolean;
}

/* ------------------------------------------------------------------ *
 * Aggregator payloads
 * ------------------------------------------------------------------ */

/** The counters over a caller's transactions. */
export interface PaymentSummary {
  totalTransactions: number;
  succeededCount: number;
  failedCount: number;
  lastTransactionAt: string | null;
}

/** The payload of `GET /api/v1/me`. */
export interface MeResponse {
  user: AuthUser;
  summary: PaymentSummary;
}

/** The payload of `GET /api/v1/dashboard`. */
export interface DashboardResponse {
  user: AuthUser;
  recentTransactions: TransactionView[];
}

/* ------------------------------------------------------------------ *
 * Identity service payloads
 * ------------------------------------------------------------------ */

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RefreshRequest {
  refreshToken: string;
}

/** What the identity service knows about a token it has verified. */
export interface VerifiedToken {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
}
