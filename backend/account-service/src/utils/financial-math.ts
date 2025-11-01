import Decimal from 'decimal.js-light';
import { config } from '../config';
import { BigNumber as BN } from 'decimal.js-light';

// Configure Decimal.js for high precision
Decimal.set({
  precision: 50, // High precision for financial calculations
  rounding: Decimal[config.bigNumber.roundingMode as keyof typeof Decimal],
  toExpNeg: -18,
  toExpPos: 50,
  maxE: 50,
  minE: -50,
  modulo: Decimal.ROUND_DOWN,
  crypto: true
});

/**
 * Utility class for high-precision financial calculations
 * Uses Decimal.js-light for BigNumber precision with financial rounding rules
 */
export class FinancialMath {
  private static readonly MAX_AMOUNT = new BN(config.bigNumber.maxAmount);
  private static readonly PRECISION_DECIMALS = config.bigNumber.precision;

  /**
   * Create BigNumber from string/number with validation
   */
  static from(value: string | number | BN): BN {
    try {
      const bn = new BN(value);
      if (bn.isNaN()) {
        throw new Error('Invalid number value');
      }
      if (bn.abs().gt(this.MAX_AMOUNT)) {
        throw new Error('Amount exceeds maximum allowed value');
      }
      return bn;
    } catch (error) {
      throw new Error(`Failed to create BigNumber from ${value}: ${error}`);
    }
  }

  /**
   * Add two amounts with validation
   */
  static add(a: string | number | BN, b: string | number | BN): BN {
    const aBN = this.from(a);
    const bBN = this.from(b);
    const result = aBN.plus(bBN);
    
    if (result.abs().gt(this.MAX_AMOUNT)) {
      throw new Error('Addition result exceeds maximum allowed value');
    }
    
    return result;
  }

  /**
   * Subtract two amounts with validation
   */
  static subtract(a: string | number | BN, b: string | number | BN): BN {
    const aBN = this.from(a);
    const bBN = this.from(b);
    const result = aBN.minus(bBN);
    
    if (result.abs().gt(this.MAX_AMOUNT)) {
      throw new Error('Subtraction result exceeds maximum allowed value');
    }
    
    return result;
  }

  /**
   * Multiply two amounts with validation
   */
  static multiply(a: string | number | BN, b: string | number | BN): BN {
    const aBN = this.from(a);
    const bBN = this.from(b);
    const result = aBN.mul(bBN);
    
    if (result.abs().gt(this.MAX_AMOUNT)) {
      throw new Error('Multiplication result exceeds maximum allowed value');
    }
    
    return result;
  }

  /**
   * Divide two amounts with validation
   */
  static divide(a: string | number | BN, b: string | number | BN): BN {
    const aBN = this.from(a);
    const bBN = this.from(b);
    
    if (bBN.eq(0)) {
      throw new Error('Division by zero');
    }
    
    const result = aBN.div(bBN);
    
    if (result.abs().gt(this.MAX_AMOUNT)) {
      throw new Error('Division result exceeds maximum allowed value');
    }
    
    return result;
  }

  /**
   * Compare two amounts
   * @returns -1 if a < b, 0 if a == b, 1 if a > b
   */
  static compare(a: string | number | BN, b: string | number | BN): number {
    const aBN = this.from(a);
    const bBN = this.from(b);
    return aBN.comparedTo(bBN);
  }

  /**
   * Check if amount a is greater than amount b
   */
  static gt(a: string | number | BN, b: string | number | BN): boolean {
    return this.compare(a, b) > 0;
  }

  /**
   * Check if amount a is greater than or equal to amount b
   */
  static gte(a: string | number | BN, b: string | number | BN): boolean {
    return this.compare(a, b) >= 0;
  }

  /**
   * Check if amount a is less than amount b
   */
  static lt(a: string | number | BN, b: string | number | BN): boolean {
    return this.compare(a, b) < 0;
  }

  /**
   * Check if amount a is less than or equal to amount b
   */
  static lte(a: string | number | BN, b: string | number | BN): boolean {
    return this.compare(a, b) <= 0;
  }

  /**
   * Check if amount a equals amount b
   */
  static eq(a: string | number | BN, b: string | number | BN): boolean {
    return this.compare(a, b) === 0;
  }

  /**
   * Absolute value
   */
  static abs(a: string | number | BN): BN {
    return this.from(a).abs();
  }

  /**
   * Round to specified decimal places
   */
  static round(a: string | number | BN, decimals: number = this.PRECISION_DECIMALS): BN {
    return this.from(a).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
  }

  /**
   * Floor to specified decimal places
   */
  static floor(a: string | number | BN, decimals: number = this.PRECISION_DECIMALS): BN {
    return this.from(a).toDecimalPlaces(decimals, Decimal.ROUND_DOWN);
  }

  /**
   * Ceiling to specified decimal places
   */
  static ceil(a: string | number | BN, decimals: number = this.PRECISION_DECIMALS): BN {
    return this.from(a).toDecimalPlaces(decimals, Decimal.ROUND_UP);
  }

  /**
   * Convert to integer (remove decimal places)
   */
  static toInteger(a: string | number | BN): BN {
    return this.from(a).toInteger();
  }

  /**
   * Convert to string with specified decimals
   */
  static toString(a: string | number | BN, decimals?: number): string {
    if (decimals !== undefined) {
      return this.from(a).toDecimalPlaces(decimals).toString();
    }
    return this.from(a).toString();
  }

  /**
   * Convert to fixed decimal string
   */
  static toFixed(a: string | number | BN, decimals: number = this.PRECISION_DECIMALS, format?: any): string {
    return this.from(a).toFixed(decimals, format);
  }

  /**
   * Convert from wei to ether (ETH units)
   */
  static fromWei(wei: string | number | BN, decimals: number = 18): BN {
    return this.from(wei).div(new BN(10).pow(decimals));
  }

  /**
   * Convert from ether to wei (ETH units)
   */
  static toWei(ether: string | number | BN, decimals: number = 18): BN {
    return this.from(ether).mul(new BN(10).pow(decimals));
  }

  /**
   * Calculate percentage of amount
   */
  static percentage(amount: string | number | BN, percentage: string | number | BN): BN {
    const amountBN = this.from(amount);
    const percentageBN = this.from(percentage);
    return amountBN.mul(percentageBN).div(100);
  }

  /**
   * Calculate percentage difference between two amounts
   */
  static percentageDifference(oldValue: string | number | BN, newValue: string | number | BN): BN {
    const oldBN = this.from(oldValue);
    const newBN = this.from(newValue);
    return newBN.minus(oldBN).div(oldBN).mul(100);
  }

  /**
   * Calculate compound interest
   */
  static compoundInterest(
    principal: string | number | BN,
    rate: string | number, // percentage (e.g., 5 for 5%)
    time: string | number, // years
    compoundsPerYear: number = 1
  ): BN {
    const p = this.from(principal);
    const r = this.from(rate).div(100);
    const t = this.from(time);
    const n = new BN(compoundsPerYear);
    
    return p.mul(new BN(1).add(r.div(n)).pow(n.mul(t)));
  }

  /**
   * Calculate simple interest
   */
  static simpleInterest(
    principal: string | number | BN,
    rate: string | number, // percentage
    time: string | number // years
  ): BN {
    const p = this.from(principal);
    const r = this.from(rate).div(100);
    const t = this.from(time);
    
    return p.mul(r).mul(t);
  }

  /**
   * Calculate total with interest
   */
  static totalWithInterest(
    principal: string | number | BN,
    rate: string | number, // percentage
    time: string | number, // years
    isCompound: boolean = true,
    compoundsPerYear: number = 1
  ): BN {
    if (isCompound) {
      return this.compoundInterest(principal, rate, time, compoundsPerYear);
    } else {
      return this.add(principal, this.simpleInterest(principal, rate, time));
    }
  }

  /**
   * Calculate minimum of multiple amounts
   */
  static min(...values: (string | number | BN)[]): BN {
    if (values.length === 0) {
      throw new Error('No values provided for min calculation');
    }
    
    let min = this.from(values[0]);
    for (let i = 1; i < values.length; i++) {
      const current = this.from(values[i]);
      if (current.lt(min)) {
        min = current;
      }
    }
    return min;
  }

  /**
   * Calculate maximum of multiple amounts
   */
  static max(...values: (string | number | BN)[]): BN {
    if (values.length === 0) {
      throw new Error('No values provided for max calculation');
    }
    
    let max = this.from(values[0]);
    for (let i = 1; i < values.length; i++) {
      const current = this.from(values[i]);
      if (current.gt(max)) {
        max = current;
      }
    }
    return max;
  }

  /**
   * Sum multiple amounts
   */
  static sum(...values: (string | number | BN)[]): BN {
    return values.reduce((sum, value) => this.add(sum, value), new BN(0));
  }

  /**
   * Average of multiple amounts
   */
  static average(...values: (string | number | BN)[]): BN {
    if (values.length === 0) {
      throw new Error('No values provided for average calculation');
    }
    return this.sum(...values).div(values.length);
  }

  /**
   * Calculate fee based on amount and fee rate
   */
  static calculateFee(amount: string | number | BN, feeRate: string | number): BN {
    const amountBN = this.from(amount);
    const feeRateBN = this.from(feeRate);
    return amountBN.mul(feeRateBN).div(100);
  }

  /**
   * Calculate net amount after fee
   */
  static netAfterFee(grossAmount: string | number | BN, feeRate: string | number): BN {
    const fee = this.calculateFee(grossAmount, feeRate);
    return this.subtract(grossAmount, fee);
  }

  /**
   * Format number for display (with thousand separators)
   */
  static format(amount: string | number | BN, decimals: number = this.PRECISION_DECIMALS): string {
    const bn = this.from(amount);
    const formatted = bn.toFixed(decimals);
    
    // Add thousand separators
    const parts = formatted.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

  /**
   * Validate amount is within acceptable range
   */
  static validateRange(amount: string | number | BN, min?: string | number | BN, max?: string | number | BN): boolean {
    const amountBN = this.from(amount);
    
    if (min !== undefined) {
      const minBN = this.from(min);
      if (amountBN.lt(minBN)) {
        return false;
      }
    }
    
    if (max !== undefined) {
      const maxBN = this.from(max);
      if (amountBN.gt(maxBN)) {
        return false;
      }
    }
    
    return true;
  }

  /**
   * Convert between currencies with exchange rate
   */
  static convertCurrency(
    amount: string | number | BN,
    fromRate: string | number | BN,
    toRate: string | number | BN
  ): BN {
    const amountBN = this.from(amount);
    const fromBN = this.from(fromRate);
    const toBN = this.from(toRate);
    
    // Convert to base currency then to target
    return amountBN.mul(toBN).div(fromBN);
  }
}

// Export constants for convenience
export const ZERO = new BN(0);
export const ONE = new BN(1);
export const TEN = new BN(10);
export const HUNDRED = new BN(100);
export const THOUSAND = new BN(1000);

// Export configured BN for use in other parts of the application
export { Decimal as BigNumber };
