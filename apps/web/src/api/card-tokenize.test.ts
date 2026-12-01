import { describe, expect, it } from 'vitest';

import { passesLuhn } from './card-tokenize';

describe('passesLuhn', () => {
  it('accepts the card that succeeds in the demo', () => {
    expect(passesLuhn('4242424242424242')).toBe(true);
  });

  it('accepts the card that is declined in the demo', () => {
    expect(passesLuhn('4000000000000002')).toBe(true);
  });

  it('accepts the card that is expired in the demo', () => {
    expect(passesLuhn('4000000000000069')).toBe(true);
  });

  it('tolerates spaces and dashes', () => {
    expect(passesLuhn('4242 4242 4242 4242')).toBe(true);
    expect(passesLuhn('4242-4242-4242-4242')).toBe(true);
  });

  it('rejects a number with a bad check digit', () => {
    expect(passesLuhn('4242424242424241')).toBe(false);
  });

  it('rejects letters', () => {
    expect(passesLuhn('42424242424242ab')).toBe(false);
  });

  it('rejects an empty value', () => {
    expect(passesLuhn('')).toBe(false);
  });

  it('rejects a number that is too short', () => {
    expect(passesLuhn('42424242')).toBe(false);
  });

  it('rejects a number that is too long', () => {
    expect(passesLuhn('4242424242424242424242')).toBe(false);
  });
});
