# Usage

One row per agent session. In Gemini CLI, type `/stats` before you quit and copy the input and output tokens. Copilot shows credits instead of tokens: write those in the credits column. The free tier charges nothing, so record what the session **would cost at the provider's published list price**, and note once below the table which price list you used. Leave the cost empty for rows that show credits.

| Date | Tool | Input tokens | Output tokens | Credits (if no tokens) | List-price cost |
| --- | --- | --- | --- | --- | --- |
| 2026-06-06 | Gemini CLI | 1500 | 800 | - | $0.00 |
| 2026-11-29 | Gemini CLI (Session 1) | 418335 | 2934 | - | $0.04201 |
| 2026-12-02 | Gemini CLI (Session 2) | 207769 | 114 | - | $0.02703 |
| 2026-12-02 | Gemini CLI (Session 3) | 707534 | 1641 | - | $0.07501 |
| 2026-12-11 | ChatGPT | N/A | N/A | N/A | N/A |

ChatGPT was used for implementation guidance, debugging,
test interpretation and documentation support.
Exact token usage was not available.


## Exercise 4 pricing notes

Model: gemini-3.5-flash-lite.

Google standard paid API prices checked on 2026-12-11:

- Input: $0.30 per million tokens.
- Cached input: $0.03 per million tokens.
- Output: $2.50 per million tokens.

Cached input tokens:
- Session 1: 336382.
- Session 2: 131799.
- Session 3: 523530.

The estimated cost assumes cached tokens are included
in the reported input totals.

Total estimated cost for these three sessions: $0.14405.
These are list-price estimates, not actual charges.
Additional thinking tokens and cache storage costs
were not separately measured.

Source: https://ai.google.dev/gemini-api/docs/pricing

## Exercise 5 - Adversarial review

Model: gemini-3.5-flash-lite
Tool: Gemini CLI

| Date | Session | Requests | Input tokens | Cached input | Output tokens | Estimated cost |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 2026-12-12 | Peer review Pass A | 8 | 164679 | 121737 | 867 | $0.01870 |
| 2026-12-12 | Peer review Pass B | 14 | 259209 | 210962 | 2019 | $0.02585 |
| Total | | 22 | 423888 | 332699 | 2886 | $0.04455 |

Pricing assumptions from the Exercise 4 pricing notes:

- Input: $0.30 per million tokens.
- Cached input: $0.03 per million tokens.
- Output: $2.50 per million tokens.

Cached tokens are assumed to be included in the
reported input totals.

These are estimated list-price costs, not actual charges.

Pass B encountered an API quota error and continued
after retrying.

ChatGPT was also used for verification guidance,
test interpretation and documentation.
Exact ChatGPT token usage was not available.
