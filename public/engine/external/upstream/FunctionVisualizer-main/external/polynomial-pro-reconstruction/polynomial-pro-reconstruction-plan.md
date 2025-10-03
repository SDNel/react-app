# Polynomial Pro Reconstruction Plan

## Strategic Overview

### Primary Goal
Integrate valuable features from polynomial-pro into the clean Phase 1-4 architecture while maintaining or improving performance and user experience.

### Key Decision: Plotly Integration

**Recommendation: KEEP PLOTLY (with architectural improvements)**

**Rationale:**
1. Plotly provides professional visualization with minimal code
2. The overlay solution successfully solves interaction conflicts
3. Scroll wheel zooming and mouse drag panning work perfectly
4. Attempting to replicate Plotly's features would require significant effort
5. We can decouple gradually in future phases if needed

**Alternative Consideration:**
If we must remove Plotly, we would need:
- Custom canvas rendering (significant effort)
- Custom zoom/pan implementation
- Custom axis rendering and labeling
- Custom grid and coordinate system
- Estimated effort: 2-3 weeks vs 2-3 days with Plotly

## Phase 1: Foundation Setup (Day 1, Hours 1-3)

### Objective
Establish the base architecture combining Phase 1-4 clean implementation with Plotly visualization.

### Tasks

#### 1.1 Create Base Structure
```bash
polynomial-pro-reconstructed/
├── index.html
├── core/
│   ├── cluster-model.js        # From Phase 1-2
│   ├── cluster-registry.js     # From Phase 1-2
│   ├── cluster-operations.js   # From Phase 1-2
│   └── polynomial-math.js      # From polynomial-pro
├── controllers/
│   ├── gesture-controller.js   # From Phase 3
│   └── main-controller.js      # New, based on main-pro
├── visualization/
│   ├── complex-plane-plotly.js # New, Plotly-based
│   └── real-graph-plotly.js    # New, Plotly-based
├── algorithms/
│   └── van-hoeij-lll.js       # Direct copy from pro
└── styles/
    └── main.css
```

#### 1.2 Core Module Extraction
- Copy `ClusterRegistry`, `RealCluster`, `ConjugatePairCluster` from Phase 1-4
- Extract `PolynomialMath` class from polynomial-pro.js
- Copy `VanHoeijLLL` class unchanged (it works perfectly)

#### 1.3 Initial HTML Setup
```html
<!DOCTYPE html>
<html>
<head>
    <script src="https://cdn.plot.ly/plotly-latest.min.js"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/mathjs/11.11.0/math.min.js"></script>
</head>
<body>
    <div id="complex-plane"></div>
    <div id="real-graph"></div>
    <div id="factor-form"></div>
    <div id="expanded-form"></div>
</body>
</html>
```

### Testing Checkpoint
- [ ] Van Hoeij can factor test polynomials
- [ ] Cluster registry manages clusters correctly
- [ ] Basic HTML loads without errors

## Phase 2: Van Hoeij Integration (Day 1, Hours 4-5)

### Objective
Integrate Van Hoeij with the cluster system for proper factorization display.

### Tasks

#### 2.1 Create Polynomial Calculator Bridge
```javascript
class PolynomialCalculator {
    constructor(registry, vanHoeij) {
        this.registry = registry;
        this.vanHoeij = vanHoeij;
    }

    factorFromClusters() {
        // Convert clusters to coefficients
        const coeffs = this.clustersToCoefficients();
        // Run Van Hoeij
        const result = this.vanHoeij.factorPolynomial(coeffs);
        // Store factors for display
        return result;
    }

    clustersToCoefficients() {
        // Convert cluster representation to polynomial coefficients
    }
}
```

#### 2.2 Factor Display System
- Port factor display logic from main-pro.js
- Implement multiplicity notation (x - 1)³
- Handle irreducible quadratics properly

### Testing Checkpoint
- [ ] (x-1)²(x+1)² factors correctly
- [ ] (x²+1)³ displays with exponent notation
- [ ] High-degree polynomials factor successfully

## Phase 3: Plotly Complex Plane (Day 1, Hours 6-8)

### Objective
Implement complex plane visualization with root dragging using Plotly and overlay system.

### Tasks

#### 3.1 Basic Plotly Setup
```javascript
class ComplexPlanePlotly {
    constructor(containerId, registry) {
        this.containerId = containerId;
        this.registry = registry;
        this.overlay = null;
        this.initPlotly();
        this.setupOverlay();
    }

    initPlotly() {
        // Configure Plotly for complex plane
        const layout = {
            xaxis: { title: 'Real', zeroline: true },
            yaxis: { title: 'Imaginary', zeroline: true },
            dragmode: 'pan',
            hovermode: 'closest'
        };

        const config = {
            scrollZoom: true,
            displayModeBar: true
        };

        Plotly.newPlot(this.containerId, [], layout, config);
    }
}
```

#### 3.2 Overlay System Implementation
- Copy overlay pattern from complex-plane-pro.js
- Adapt to work with cluster model instead of raw roots
- Implement cursor state management

#### 3.3 Cluster Visualization
```javascript
renderClusters() {
    const traces = [];

    for (const cluster of this.registry.clusters.values()) {
        if (cluster.type === 'real') {
            traces.push(this.createRealClusterTrace(cluster));
        } else {
            traces.push(this.createConjugatePairTrace(cluster));
        }
    }

    Plotly.react(this.containerId, traces);
}
```

### Testing Checkpoint
- [ ] Clusters render correctly on complex plane
- [ ] Scroll wheel zooming works
- [ ] Pan with mouse drag works
- [ ] Overlay activates near clusters

## Phase 4: Root Dragging Integration (Day 2, Hours 1-3)

### Objective
Connect GestureController from Phase 3 with Plotly visualization.

### Tasks

#### 4.1 Connect Gesture Controller
```javascript
class ComplexPlanePlotly {
    setupGestureController(gestureController) {
        this.gesture = gestureController;

        // Wire overlay events to gesture controller
        this.overlay.addEventListener('mousedown', (e) => {
            const worldPos = this.screenToWorld(e.clientX, e.clientY);
            this.gesture.handleMouseDown(worldPos.x, worldPos.y);
        });
    }
}
```

#### 4.2 Coordinate System Bridge
- Implement screenToWorld accounting for Plotly margins
- Implement worldToScreen for overlay positioning
- Handle Plotly's coordinate system quirks

#### 4.3 Visual Feedback
- Port ghost/preview rendering from complex-plane-pro
- Implement snap indicators
- Add merge target highlighting

### Testing Checkpoint
- [ ] Can drag real clusters along real axis
- [ ] Can drag conjugate pairs maintaining symmetry
- [ ] Shift+drag creates new clusters correctly
- [ ] Merging works at close proximity

## Phase 5: Real Graph with Plotly (Day 2, Hours 4-6)

### Objective
Implement real graph visualization with curve dragging.

### Tasks

#### 5.1 Real Graph Plotly Setup
```javascript
class RealGraphPlotly {
    constructor(containerId, registry, polynomialMath) {
        this.containerId = containerId;
        this.registry = registry;
        this.polynomialMath = polynomialMath;
        this.initPlotly();
        this.setupCurveDragging();
    }
}
```

#### 5.2 Curve Dragging Implementation
- Port curve proximity detection from real-graph-pro
- Implement horizontal/vertical translation
- Connect to polynomial coefficient updates

#### 5.3 Critical Points Visualization
- Show real roots as red dots
- Show extrema as green dots
- Show double roots as orange dots

### Testing Checkpoint
- [ ] Polynomial curve renders correctly
- [ ] Can drag curve horizontally and vertically
- [ ] Critical points update correctly
- [ ] Synchronizes with complex plane

## Phase 6: Synchronization System (Day 2, Hours 7-8)

### Objective
Implement bidirectional synchronization between all components.

### Tasks

#### 6.1 Main Controller
```javascript
class MainController {
    constructor() {
        this.registry = new ClusterRegistry();
        this.vanHoeij = new VanHoeijLLL();
        this.calculator = new PolynomialCalculator(this.registry, this.vanHoeij);
        this.complexPlane = new ComplexPlanePlotly('complex-plane', this.registry);
        this.realGraph = new RealGraphPlotly('real-graph', this.registry);

        this.setupSynchronization();
    }

    setupSynchronization() {
        // Registry change → Update visualizations
        this.registry.on('change', () => {
            this.complexPlane.render();
            this.realGraph.updateFromClusters();
            this.updateFactorDisplay();
        });
    }
}
```

#### 6.2 Update Flows
- Cluster changes → Recalculate coefficients → Update graphs
- Curve drag → Update coefficients → Update clusters → Update complex plane
- Maintain single source of truth (registry)

### Testing Checkpoint
- [ ] Complex plane drag updates real graph
- [ ] Real graph drag updates complex plane
- [ ] Factor form updates correctly
- [ ] No circular updates or infinite loops

## Phase 7: UI Polish and Features (Day 3, Hours 1-4)

### Objective
Add professional UI elements and missing features.

### Tasks

#### 7.1 Control Panel
- Polynomial type selector
- Degree adjustment
- Reset button
- Smart rescale button

#### 7.2 Algebra Display
- Factor form with multiplicities
- Expanded form
- Real-time updates during drag

#### 7.3 Visual Enhancements
- Multiplicity indicators
- Color coding (red/blue/purple)
- Hover tooltips
- Drag hints

### Testing Checkpoint
- [ ] All UI controls functional
- [ ] Visual feedback clear and responsive
- [ ] Professional appearance

## Phase 8: Performance Optimization (Day 3, Hours 5-6)

### Objective
Ensure smooth performance for high-degree polynomials.

### Tasks

#### 8.1 Debouncing
- Throttle updates during dragging
- Batch registry notifications
- Defer expensive calculations

#### 8.2 Rendering Optimization
- Use Plotly.react instead of newPlot
- Minimize trace rebuilding
- Cache coordinate conversions

#### 8.3 Mathematical Optimization
- Cache polynomial evaluations
- Optimize root finding for common cases
- Limit Van Hoeij precision for real-time updates

### Testing Checkpoint
- [ ] Smooth dragging up to degree 15
- [ ] No lag during continuous manipulation
- [ ] Memory usage stable

## Phase 9: Testing and Refinement (Day 3, Hours 7-8)

### Objective
Comprehensive testing and bug fixes.

### Test Cases

#### 9.1 Mathematical Accuracy
- [ ] (x-1)⁷ factors correctly
- [ ] (x²+1)³ displays properly
- [ ] High multiplicity roots handled
- [ ] Irreducible factors preserved

#### 9.2 Interaction Testing
- [ ] All drag modes work
- [ ] Overlay activation reliable
- [ ] Zoom/pan doesn't interfere
- [ ] Touch events supported (if applicable)

#### 9.3 Edge Cases
- [ ] Empty polynomial
- [ ] Single root
- [ ] All real roots
- [ ] All complex roots
- [ ] Degree 20+ handling

## Risk Mitigation Strategies

### High-Risk Areas

#### 1. Plotly Coordinate System
**Risk**: Complex margin calculations break
**Mitigation**:
- Create comprehensive coordinate test suite
- Document all offset calculations
- Fallback to fixed margins if detection fails

#### 2. Performance Degradation
**Risk**: High-degree polynomials cause lag
**Mitigation**:
- Implement degree limits with warnings
- Progressive rendering for complex visualizations
- Web worker for heavy calculations (future)

#### 3. Synchronization Loops
**Risk**: Circular updates between components
**Mitigation**:
- Update flags to prevent recursion
- Centralized state management
- Comprehensive logging during development

### Rollback Plan

If the reconstruction fails or introduces critical bugs:

1. **Hour 4 Checkpoint**: If Van Hoeij integration fails, continue with simple factorization
2. **Day 1 End**: If Plotly integration problematic, consider canvas-based approach
3. **Day 2 Midpoint**: If synchronization broken, simplify to unidirectional updates
4. **Final Fallback**: Return to original polynomial-pro with documented issues

## Success Metrics

### Must Have (Critical)
- [x] Van Hoeij factorization working
- [x] Root dragging functional
- [x] Scroll wheel zoom working
- [x] Mouse pan working
- [x] Complex plane ↔ Real graph sync

### Should Have (Important)
- [x] Curve dragging on real graph
- [x] Factor form with multiplicities
- [x] Performance acceptable for degree ≤ 15
- [x] Clean separation of concerns

### Nice to Have (Optional)
- [ ] Touch support
- [ ] Keyboard shortcuts
- [ ] Export functionality
- [ ] Undo/redo system
- [ ] Animation smoothing

## Implementation Order Rationale

1. **Foundation First**: Establish clean architecture before adding features
2. **Van Hoeij Early**: Core mathematical engine needed throughout
3. **Plotly Before Dragging**: Visualization must exist before interaction
4. **Complex Plane Before Real Graph**: Simpler, proves the pattern
5. **Synchronization Late**: Easier with all components in place
6. **Polish Last**: Functionality before aesthetics

## Conclusion

This plan provides a systematic approach to reconstructing the polynomial-pro application on top of the clean Phase 1-4 architecture. By keeping Plotly and the proven overlay system, we can achieve the same functionality with better code organization.

The modular approach allows for testing at each phase and provides multiple rollback points if issues arise. The estimated 3-day timeline is aggressive but achievable given that we're primarily reorganizing existing, working code rather than solving new problems.

Key success factors:
1. Preserve what works (Van Hoeij, overlay system)
2. Improve what's problematic (state management, code organization)
3. Test continuously to prevent regression
4. Maintain fallback options at each phase