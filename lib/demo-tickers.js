// The demo's model tickers (SPEC.md §5.11), in a module with no imports so the site, the site-edit Pages Function and
// the scripts can all share one list: scripts/demo-prices.js re-exports these, tests/demo-leak.test.js checks none of
// them is held, watched, exited or rejected in data/, and site editing (SPEC.md §5.15) refuses to add one to the
// watchlist for the same reason.

/** Six companies held as positions. */
export const DEMO_STOCKS = Object.freeze(['AAPL', 'NVDA', 'AMZN', 'GOOGL', 'JPM', 'COST']);
/** Four exchange-traded funds held as funds. */
export const DEMO_FUNDS = Object.freeze(['VOO', 'QQQ', 'SCHD', 'BND']);
/** Three companies on the demo's watchlist. */
export const DEMO_WATCH = Object.freeze(['HD', 'XOM', 'PG']);
/** The ten names the model book holds. */
export const DEMO_HELD = Object.freeze([...DEMO_STOCKS, ...DEMO_FUNDS]);
/** Every ticker the demo uses. */
export const DEMO_TICKERS = Object.freeze([...DEMO_HELD, ...DEMO_WATCH]);
