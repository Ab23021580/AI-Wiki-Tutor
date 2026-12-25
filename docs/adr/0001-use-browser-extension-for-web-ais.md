# Use Browser Extension / Automation for Web AI Integration

Instead of calling paid vendor APIs, we will connect to multiple web-based AI tools via a Chrome extension / browser automation that interacts with the user's already logged-in tabs. This eliminates extra API billing by reusing existing web subscriptions, at the cost of coupling to third-party web UIs (DOM changes, rate limits, and CAPTCHAs).

## Considered Options

- **Official AI APIs**: Most reliable and fastest, with structured outputs, but requires API keys and pay-per-token billing.
- **Hybrid (web automation + API synthesis)**: Free collection via web tabs, paid API only for final encyclopedia synthesis. Rejected as the primary path for now to avoid mandatory API setup.
- **Semi-auto copy/paste helper**: Lowest fragility, but breaks the one-click deepening and broadening workflow.
