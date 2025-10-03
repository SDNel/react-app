## Summary
Briefly describe the change in 1–2 lines.

## Files Changed
- List key files and what changed.

## Testing
- How you tested locally (commands, screenshots, pages).
- Run `node test/run.js` → expect all green.
- Optional: manual demo `python3 -m http.server 8011` and steps.

## Backward Compatibility
- Any breaking changes or behavior differences?

## Reviewer Checklist
- [ ] Unit tests pass locally
- [ ] No stray debug logs or dev overlays left on
- [ ] Registry observer emits coalesced events as expected
- [ ] Controller remains the single viewport authority
- [ ] Polynomial recompute only on commit (or scheduled)
