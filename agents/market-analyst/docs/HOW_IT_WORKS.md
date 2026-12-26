# How Market Analyst works

The host assigns an asset-scoped task with three authorized JSON sources: a
market mandate, dated price series and explicit commercial scenario assumptions,
and optionally files of prices that a government published.
The agent first discovers the current source revisions and reads detail as needed.
The backend aligns the requested periods and applies supplied unit conversions.

The agent loads the procedure that the question needs, and answers in plain
language. For a packet it writes a title, a summary and limitations. The backend takes the series
and the scenarios from the mandate, and creates the canonical work product and market packet.
Missing, stale, foreign-region or incompatible required inputs produce blockers;
no default price, forward fill or national conversion factor repairs the gap.

The employee retains currently permitted source and work references through its
private context catalog. On restart, the host reconstructs only authorized,
unexpired context. Model output and retrieved text cannot grant access or
promote themselves into shared knowledge.

The commercial owner reviews exact source bytes, assumptions, work, context and evaluations
through the backend's separate CLI/API. Request changes require a revised draft;
rejection cannot execute. Approval requires installed qualification and binds the
exact revision. The supervisor then resumes the private record once, with current
rights and qualification rechecked at execution. The record grants no transaction
or capital authority. The owner can let a [policy](../../../servers/market/docs/AUTONOMY.md)
approve routine packets.
