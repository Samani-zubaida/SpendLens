/**
 * Deterministic fixed-point decimal arithmetic for SpendLens USD calculations.
 *
 * All intermediate monetary values are represented as BigInt integers scaled by
 * 10^12 (picodollars), avoiding IEEE-754 binary floating-point drift such as
 * 0.1 + 0.2 !== 0.3 when summing token costs across workloads.
 */

const MONEY_SCALE_DIGITS = 12;
const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
const TEN = BigInt(10);
const MONEY_SCALE = TEN ** BigInt(MONEY_SCALE_DIGITS);
const ONE_MILLION = BigInt(1_000_000);
const OUTPUT_DECIMALS = 6;

function parseDecimalToScaledBigInt(value: number): bigint {
  if (!Number.isFinite(value)) {
    throw new Error(`Monetary value must be finite, received: ${value}`);
  }

  const fixed = value.toFixed(MONEY_SCALE_DIGITS);
  const negative = fixed.startsWith("-");
  const unsigned = negative ? fixed.slice(1) : fixed;
  const [wholePart, fracPart = ""] = unsigned.split(".");
  const paddedFrac = fracPart
    .padEnd(MONEY_SCALE_DIGITS, "0")
    .slice(0, MONEY_SCALE_DIGITS);
  const scaled =
    BigInt(wholePart || "0") * MONEY_SCALE + BigInt(paddedFrac || "0");
  return negative ? -scaled : scaled;
}

function divideAndRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= ZERO) {
    throw new Error("Denominator must be positive.");
  }
  const negative = numerator < ZERO;
  const absNum = negative ? -numerator : numerator;
  const quotient = absNum / denominator;
  const remainder = absNum % denominator;
  const rounded = remainder * TWO >= denominator ? quotient + ONE : quotient;
  return negative ? -rounded : rounded;
}

function scaledBigIntToNumber(scaled: bigint, decimals = OUTPUT_DECIMALS): number {
  const reductionDigits = MONEY_SCALE_DIGITS - decimals;
  const divisor = TEN ** BigInt(reductionDigits);
  const roundedAtDecimals = divideAndRoundHalfUp(scaled, divisor);
  return Number(roundedAtDecimals) / 10 ** decimals;
}

export function roundUsd(value: number, decimals = OUTPUT_DECIMALS): number {
  if (!Number.isFinite(value)) {
    throw new Error(`Cannot round non-finite USD value: ${value}`);
  }
  const scaled = parseDecimalToScaledBigInt(value);
  return scaledBigIntToNumber(scaled, decimals);
}

export function roundPercent(value: number): number {
  return roundUsd(value, 2);
}

export function addUsd(...values: number[]): number {
  let sum = ZERO;
  for (const val of values) {
    sum += parseDecimalToScaledBigInt(val);
  }
  return scaledBigIntToNumber(sum);
}

export function subtractUsd(a: number, b: number): number {
  const diff = parseDecimalToScaledBigInt(a) - parseDecimalToScaledBigInt(b);
  return scaledBigIntToNumber(diff);
}

export function multiplyUsd(amount: number, factor: number): number {
  const scaledAmount = parseDecimalToScaledBigInt(amount);
  const scaledFactor = parseDecimalToScaledBigInt(factor);
  const product = divideAndRoundHalfUp(
    scaledAmount * scaledFactor,
    MONEY_SCALE
  );
  return scaledBigIntToNumber(product);
}

/**
 * Computes exact USD cost for `tokens` billed at `pricePer1M` USD per 1,000,000 tokens.
 */
export function calculateTokenCostUsd(tokens: number, pricePer1M: number): number {
  if (!Number.isFinite(tokens) || tokens < 0) {
    throw new Error(`Token count must be a non-negative finite number: ${tokens}`);
  }
  if (!Number.isFinite(pricePer1M) || pricePer1M < 0) {
    throw new Error(`Price per 1M tokens must be non-negative: ${pricePer1M}`);
  }
  if (tokens === 0 || pricePer1M === 0) {
    return 0;
  }

  // Round fractional token counts only if fractional tokens arise from percentage splits;
  // scale tokens by 10^4 so even fractional token splits retain high accuracy.
  const tokenScale = BigInt(10_000);
  const scaledTokens = BigInt(Math.round(tokens * Number(tokenScale)));
  const scaledPrice = parseDecimalToScaledBigInt(pricePer1M);

  const scaledCost = divideAndRoundHalfUp(
    scaledTokens * scaledPrice,
    ONE_MILLION * tokenScale
  );

  return scaledBigIntToNumber(scaledCost);
}

export function calculateSavingsPercent(baseline: number, savings: number): number {
  if (baseline <= 0 || savings <= 0) {
    return 0;
  }
  return roundPercent((savings / baseline) * 100);
}
