# Open Questions for Reviewer

## Priority Questions

### 1. Landing Distance Verification
**Question**: Can you confirm the landing-based distance calculations are now correct in all three locations?
- `resolveCollisions` for RC↔RC (line ~506)
- `resolveCollisions` for CPC↔CPC (line ~483)
- `shouldMerge` method (line ~588)

**Why it matters**: This was the blocking issue from review #2.

### 2. Runtime Property Access
**Question**: Can you verify that `landPair` and `findNearestRealMergeTarget` now correctly access the return value from `resolveCollisions`?

**Expected**: `resolveCollisions` returns `{ cluster, distance, landingPos }` and callers use `best.cluster`.

### 3. Module Export Structure
**Question**: Does the consolidated export at the end properly expose all 6 classes for external use?

**Expected**: Single `module.exports` with all classes accessible.

## Design Decisions to Validate

### 4. Axis Snap Behavior
**Current Implementation**:
- Visual-only during drag (changes display position)
- Actual conversion happens on release
- Hysteresis: enter at 2px, exit at 5px

**Question**: Is this the correct interpretation of "visual-only" from the spec?

### 5. CPC Imaginary Storage
**Current Implementation**: Always store imaginary as positive using `Math.abs()`

**Question**: Confirm this is the intended behavior for maintaining conjugate pair constraints.

### 6. Collision Resolution Tie-Breaking
**Current Implementation** (in order):
1. Smallest distance to landing position
2. Highest multiplicity/pairs
3. Lowest cluster ID

**Question**: Is this the correct precedence order?

## Edge Cases Needing Clarification

### 7. Zero-Distance Merges
**Scenario**: Two clusters at exactly the same position
**Current**: Would merge based on pixel threshold (0 < threshold)
**Question**: Should there be special handling for exact overlap?

### 8. Machine Epsilon vs Pixel Threshold
**Current**: CPC→RC conversion uses both:
- Pixel distance < AxisSnap.pixels
- OR absolute value < machine epsilon

**Question**: Is the OR condition correct, or should it be AND?

### 9. Canonicalization Scope
**Current**: Only merges clusters of the same type
**Question**: Should canonicalization ever convert between types (e.g., CPC with imag≈0 to RC)?

## Performance Considerations

### 10. Quadratic Complexity in Collision Resolution
**Current**: O(n²) checking all pairs for shadowing
**Question**: Is this acceptable for expected cluster counts, or should we optimize?

## Future Phase Questions

### 11. Gesture Controller Interface
**Question**: Should operations module expose additional methods for Phase 3, or is the current API sufficient?

### 12. Undo/Redo Support
**Question**: Should operations track state for undo/redo, or will that be handled at a higher level?

---

## Notes for Reviewer

These questions are ranked by priority. Questions 1-3 are critical for passing this review. Questions 4-9 are about correctness of interpretation. Questions 10-12 are forward-looking but not blocking.

Feel free to address only the critical questions if time is limited.