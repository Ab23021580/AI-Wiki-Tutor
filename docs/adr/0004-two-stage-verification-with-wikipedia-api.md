# Two-Stage Verification with Official Wikipedia API

Verification runs in two stages separately from the five generative providers: first, pulling baseline definitions from Wikipedia as grounding context before decomposition; second, checking contradictions, key numbers, dates, and specific claims against both Wikipedia and logged-out Google AI Mode after synthesis. Wikipedia is queried via its free public REST/MediaWiki API (zh-first, en fallback) rather than browser tab automation for speed and reliability, while logged-out Google AI Mode uses a temporary background tab under the same auto-skip error contract.

## Considered Options

- **Single post-synthesis verification only**: Skips baseline Wikipedia grounding, increasing drift during prompt decomposition.
- **Parallel initial query only**: Sends the raw seed input to fact-checkers without checking specific contradictions produced by generative providers.
- **Browser automation for Wikipedia**: Unnecessary DOM fragility when a free public API exists.
