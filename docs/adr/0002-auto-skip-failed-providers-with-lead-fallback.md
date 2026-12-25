# Auto-Skip Failed Providers with Lead Fallback

When a web AI provider fails during an expansion run (rate limit, login wall, CAPTCHA, timeout, or DOM mismatch), the run auto-skips it, records a brief error line at the bottom of the result, and completes using the remaining providers—without pausing or exposing manual retry/copy-paste fallback UI. For stages requiring a single lead provider (decomposition, synthesis, and Socratic teaching), the system automatically falls back down the user's configured priority order.

## Considered Options

- **Strict pause & wait**: Blocks the entire batch whenever any provider fails or shows a CAPTCHA. Rejected because it breaks low-friction automation.
- **Partial success with manual retry/paste UI**: Keeps retry and manual paste buttons for failed providers. Rejected to keep the workflow minimal and hands-off.
