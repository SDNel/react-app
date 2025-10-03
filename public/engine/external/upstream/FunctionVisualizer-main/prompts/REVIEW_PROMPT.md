# Prompt for Mathematical Specification Review

## Context

We are developing an advanced interactive polynomial visualization system that allows users to manipulate polynomial roots directly in the complex plane. The system must maintain mathematical validity while providing intuitive interaction.

### Project Overview

**What it does**:
- Displays polynomial roots as dots in the complex plane
- Allows users to drag roots to new positions
- Automatically updates the polynomial coefficients in real-time
- Maintains mathematical constraints (e.g., complex conjugate pairs for real polynomials)
- Handles root multiplicities (e.g., (x-2)³ has a triple root at x=2)

**Key Innovation**:
Users can "peel" individual roots from multiplicity groups using Shift+drag, enabling exploration of how polynomial behavior changes as roots separate or merge.

### Technical Background

The system deals with polynomials of degree n with real coefficients. Key mathematical constraints include:
- Complex roots must appear in conjugate pairs (to maintain real coefficients)
- The sum of all root multiplicities must equal the polynomial degree
- Roots can transition between real and complex states through dragging

### Current Implementation Challenge

We need a mathematically rigorous specification that covers ALL possible interaction scenarios, including:
- Dragging single vs. multiple roots
- Peeling roots from multiplicities
- Handling complex conjugate pairs
- Merging roots when they collide
- State transitions (real ↔ complex)

## Your Task

Please conduct a rigorous mathematical analysis of the attached specification (`root-dragging-mathematical-specification.md`).

### Specifically, evaluate:

1. **Mathematical Correctness**
   - Are all polynomial invariants properly preserved?
   - Are there any scenarios that could violate mathematical constraints?
   - Is the handling of complex conjugate pairs mathematically sound?

2. **Completeness**
   - Are all possible interaction scenarios covered?
   - Are there edge cases not addressed?
   - What about degenerate cases (e.g., all roots at origin)?

3. **Logical Consistency**
   - Do the rules contradict each other anywhere?
   - Are state transitions well-defined and unambiguous?
   - Is there always a valid action for any user input?

4. **Implementation Feasibility**
   - Are the numerical tolerances appropriate?
   - Could the proposed algorithms lead to numerical instability?
   - Are there performance concerns with the approach?

5. **User Experience Implications**
   - Could any rules lead to confusing behavior?
   - Are there scenarios where the user's intent might be ambiguous?
   - Does the specification support intuitive interaction?

### Critical Scenarios to Examine

Please pay special attention to these challenging cases:

1. **Complex Conjugate Multiplicities**: What happens when dragging roots from (x²+1)² which has conjugate pairs each with multiplicity 2?

2. **Mixed Real/Complex**: How does the system handle (x-1)²(x²+1) when roots are dragged near each other?

3. **Transition Edge Cases**: What if a user drags a root to *exactly* the real axis (Im = 0)?

4. **Numerical Precision**: Are the chosen tolerances (1e-6) appropriate for all operations?

5. **Peel Operation Validity**: Can you identify any case where peeling could break the system?

### Deliverables

Please provide:
1. A list of any mathematical errors or inconsistencies found
2. Identification of missing edge cases or scenarios
3. Suggestions for improvement or clarification
4. Assessment of whether this specification is sufficient for implementation
5. Any alternative approaches that might be superior

### Additional Context

The implementation uses:
- JavaScript with complex number arithmetic
- A Root Registry system to track root relationships by ID
- Visual representation using Plotly.js
- Real-time polynomial coefficient recalculation

The goal is to create a mathematically correct, robust system that provides intuitive interaction for users ranging from students learning about polynomials to researchers exploring polynomial behavior.

---

## The Specification to Review

[The full content of root-dragging-mathematical-specification.md should be provided here or as an attachment]

---

Please be thorough and critical in your analysis. We need this specification to be bulletproof before proceeding with implementation. Challenge every assumption and consider scenarios we might have overlooked.