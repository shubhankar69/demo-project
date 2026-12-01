import { describe, expect, it } from 'vitest';

import { parseAmount } from './money';

describe('parseAmount', () => {
  it('reads whole units', () => {
    expect(parseAmount('25')).toEqual({ cents: 2500, error: null });
  });

  it('reads minor units', () => {
    expect(parseAmount('25.99')).toEqual({ cents: 2599, error: null });
  });

  it('reads a single decimal place', () => {
    expect(parseAmount('25.5')).toEqual({ cents: 2550, error: null });
  });

  it('pads a single decimal place with a zero', () => {
    expect(parseAmount('25.5').cents).toBe(2550);
  });

  it('tolerates surrounding whitespace', () => {
    expect(parseAmount('  25.99  ').cents).toBe(2599);
  });

  it('rejects an empty value', () => {
    expect(parseAmount('').error).toBe('empty');
  });

  it('rejects zero', () => {
    expect(parseAmount('0').error).toBe('not-positive');
    expect(parseAmount('0.00').error).toBe('not-positive');
  });

  it('rejects a negative amount', () => {
    expect(parseAmount('-5').error).toBe('not-a-number');
  });

  it('rejects more than two decimal places', () => {
    expect(parseAmount('25.999').error).toBe('too-many-decimals');
  });

  it('rejects letters', () => {
    expect(parseAmount('twenty five').error).toBe('not-a-number');
  });

  it('rejects an amount that is too large', () => {
    expect(parseAmount('10000000').error).toBe('too-large');
  });

  it('never produces a fractional cent', () => {
    // The point of parsing the string rather than the number: 0.1 + 0.2 is
    // 0.30000000000000004 in floating point.
    expect(parseAmount('1.15').cents).toBe(115);
    expect(Number.isInteger(parseAmount('1.15').cents)).toBe(true);
  });
});
