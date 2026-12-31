/** Numbers as a person or a model reads them. A packet for a review keeps the exact values. */
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const small = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const WHOLE_FROM = 100;

/** An amount in groups of three digits, because a model lost a digit of 1778088 while it copied it. Adding 0 turns -0 into 0. */
export const readableAmount = (value: number) =>
	Math.abs(value) < WHOLE_FROM ? small.format(Math.round(value * 100) / 100 + 0) : whole.format(value);

/** A fraction in percent, with three digits: 0.0123 is 1.23%. */
export const readablePercent = (fraction: number) =>
	`${new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 }).format(fraction * 100)}%`;
