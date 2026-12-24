# Approved work

## R95 · Interrupted recording and retry playback

Investigate a paid stream ending in generic interruption followed by a successful owner retry. Exercise the actual SDK boundary with fragmented timestamps, missing optional data, valid and truncated audio. Preserve valid recordings when safe. Distinguish pre-dispatch, uncertain delivery and storage failures with private-safe diagnostics and clear recovery. No auto-resubmission, partial saves, paid tests or live mutations.

## R96 · Start the song after retry

Trace Create → failure → explicit retry → ready on phone. Start the intended song once when idle, including background completion where supported. Preserve intentional pauses, current playback, removal, manual priority and restored-session safety. If blocked, offer immediate Play on the correct song. Check visible, hidden, paused prior song and browser refusal with fixtures. Verify no duplicate requests or surprise starts.
