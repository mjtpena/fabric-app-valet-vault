/**
 * Spec constants for Valet Vault (Day 1.5).
 * Every rule threshold lives here and is referenced by both domain logic and the About page.
 */
export const MIN_TTL = 3; // minutes
export const MAX_TTL = 15; // minutes
export const CHECKOUT_MIN = 6; // minutes assumed for checkout completion
export const OVERSELL_WARN = 0.05; // 5% Poisson oversell probability warning threshold
export const OVERSELL_CRIT = 0.2; // 20% Poisson oversell probability critical threshold
export const SAFETY_Z = 1.65; // ~95% one-sided normal service level
export const PHANTOM_YIELD = 0.25; // below 25% hold conversion over the last hour flags phantom demand
export const YIELD_WINDOW_MIN = 60; // lookback window for hold yield in minutes
