// Main Application Controller
// This file manages the overall state and coordinates between all modules

class PolynomialExplorer {
    constructor() {
        this.roots = [];
        this.polynomialCoefficients = [];
        this.isInitialized = false;
        this.currentDegree = 4; // Track current degree instead of type
        this.isDragInProgress = false; // Track if root dragging is active
        this.rootRegistry = new RootRegistry(); // Initialize the root registry

        this.init();
    }
    
    init() {
        console.log('Initializing Polynomial Explorer...');
        
        // Initialize with default polynomial
        this.loadDefaultPolynomial();
        
        // Set up event listeners
        this.setupEventListeners();
        
        this.isInitialized = true;
        console.log('Polynomial Explorer initialized successfully!');
    }
    
    loadDefaultPolynomial() {
        console.log('Loading default polynomial...');
        
        // Default quartic polynomial: x^4 - 5x^2 + 4 = (x-1)(x+1)(x-2)(x+2)
        this.currentDegree = 4;
        
        // Check if math.js is loaded, if not use fallback immediately
        if (typeof math === 'undefined') {
            console.warn('math.js not loaded, using fallback...');
            this.loadFallbackPolynomial();
            return;
        }
        
        try {
            // Default roots for x^4 - 5x^2 + 4
            const defaultRoots = [
                math.complex(-2, 0),   // Real root at -2
                math.complex(-1, 0),   // Real root at -1
                math.complex(1, 0),    // Real root at 1
                math.complex(2, 0)     // Real root at 2
            ];

            // Set the original coefficients for x^4 - 5x^2 + 4 (descending order)
            this.originalCoefficients = [1, 0, -5, 0, 4];

            this.roots = defaultRoots;
            console.log('Loaded roots:', this.roots);
            this.updateAllDisplays();
            
        } catch (error) {
            console.error('Error loading default polynomial:', error);
            // Fallback to simple representation
            this.loadFallbackPolynomial();
        }
    }
    
    loadFallbackPolynomial() {
        console.log('Loading fallback polynomial...');
        
        // Simple fallback without math.js complex numbers
        this.currentDegree = 4;

        // Set the original coefficients for x^4 - 5x^2 + 4 (descending order)
        this.originalCoefficients = [1, 0, -5, 0, 4];

        // Create simple root objects for x^4 - 5x^2 + 4
        this.roots = [
            { re: -2, im: 0 },
            { re: -1, im: 0 },
            { re: 1, im: 0 },
            { re: 2, im: 0 }
        ];
        
        this.updateAllDisplays();
    }
    
    updateAllDisplays() {
        console.log('Updating all displays...');
        
        // Update text displays
        this.updateAlgebraDisplays();
        
        // Update visualizations
        this.updateComplexPlane();
        this.updateRealGraph();
    }
    
    updateComplexPlane() {
        // Initialize complex plane if needed
        if (!this.complexPlane) {
            this.complexPlane = new ComplexPlane('complex-plane-pro');
            this.complexPlane.setRootRegistry(this.rootRegistry); // Pass registry to complex plane

            // Set up callback for when roots are dragged
            this.complexPlane.onRootDrag((newRoots, newRootData) => {
                console.log('Roots updated from dragging:', newRoots);
                this.roots = newRoots;

                // Preserve rootData if provided (maintains multiplicity info)
                if (newRootData) {
                    this.rootData = newRootData;
                    console.log('Preserving rootData with multiplicities');
                }

                // Update originalCoefficients to match the new roots (for consistent factor/expanded forms)
                // PolynomialMath.rootsToCoefficients returns ascending order
                const ascendingCoeffs = PolynomialMath.rootsToCoefficients(newRoots);
                // Convert to descending for storage
                this.originalCoefficients = [...ascendingCoeffs].reverse();

                // Set drag state to show "Computing..." for factor form
                console.log('🚀 DRAG STARTED - Setting isDragInProgress = true');
                this.isDragInProgress = true;

                // During drag: minimal updates for performance
                this.updateExpandedForm(); // Fast update - coefficient display
                this.updateFactorForm();   // Shows "Computing..." indicator

                // Skip expensive real graph update during drag for smooth performance
                // Real graph will be updated on drag end
            });

            // Set up callback for when root dragging ends
            this.complexPlane.onRootDragEnd(() => {
                this.handleDragEnd();
            });
        }
        
        // Update with current roots and enhanced data if available
        if (this.rootData) {
            this.complexPlane.updateRootsWithData(this.roots, this.rootData);
        } else {
            this.complexPlane.updateRoots(this.roots);
        }
    }
    
    updateRealGraph() {
        // Initialize real graph if needed
        if (!this.realGraph) {
            // Create graph for arbitrary degree polynomial
            this.realGraph = new RealGraph('real-graph-pro', this.currentDegree);
        }
        
        // Update with current roots and original coefficients
        this.realGraph.updateFromRoots(this.roots, this.originalCoefficients);
    }

    handleDragEnd() {
        console.log('🎯 ROOT DRAG ENDED - Updating all displays');
        console.log('🔍 DEBUG: isDragInProgress before reset:', this.isDragInProgress);

        // Use setTimeout to ensure this runs after any lingering drag callbacks
        setTimeout(() => {
            console.log('🔄 DELAYED DRAG END PROCESSING');

            // Clear drag state
            this.isDragInProgress = false;
            console.log('🔍 DEBUG: isDragInProgress after reset:', this.isDragInProgress);

            // If we have rootData preserved from dragging, update Van Hoeij factors
            if (this.rootData && this.rootRegistry) {
                console.log('📊 Using preserved rootData - maintaining multiplicities');

                // Capture current view before any updates
                let savedView = null;
                if (this.complexPlane) {
                    const plotDiv = document.getElementById('complex-plane-pro');
                    if (plotDiv && plotDiv.layout) {
                        savedView = {
                            xRange: plotDiv.layout.xaxis?.range?.slice(),
                            yRange: plotDiv.layout.yaxis?.range?.slice()
                        };
                        console.log('📸 Captured view before updates:', savedView);
                    }

                    this.complexPlane.skipNextAutoScale = true;
                    console.log('🚫 Setting skipNextAutoScale flag to prevent view reset');
                }

                // Rebuild Van Hoeij factors from updated root positions
                this.updateVanHoeijFactorsFromRootData();

                // Update the displays without recalculating roots
                this.updateAllDisplays();

                // Force restore the view after all updates
                if (savedView && savedView.xRange && savedView.yRange) {
                    setTimeout(() => {
                        console.log('🔄 Forcing view restoration to:', savedView);
                        Plotly.relayout('complex-plane-pro', {
                            'xaxis.range': savedView.xRange,
                            'yaxis.range': savedView.yRange,
                            'xaxis.autorange': false,
                            'yaxis.autorange': false
                        });
                    }, 100);
                }
            } else {
                // Set flag to prevent auto-scaling even without rootData
                if (this.complexPlane) {
                    this.complexPlane.skipNextAutoScale = true;
                    console.log('🚫 Setting skipNextAutoScale flag to prevent view reset (no rootData)');
                }

                // Recalculate factors from current root positions
                console.log('🧮 Recalculating factors from current roots...');
                // PolynomialMath.rootsToCoefficients returns ascending order
                const ascendingCoeffs = PolynomialMath.rootsToCoefficients(this.roots);
                // Convert to descending for setRootsFromCoefficients
                const descendingCoeffs = [...ascendingCoeffs].reverse();
                console.log('📊 New coefficients (ascending from roots):', ascendingCoeffs);
                console.log('📊 Converted to descending for setRootsFromCoefficients:', descendingCoeffs);
                this.setRootsFromCoefficients(descendingCoeffs);
            }

            console.log('✅ Drag end processing complete');
        }, 50); // Small delay to ensure all drag callbacks have completed
    }

    /**
     * Update Van Hoeij factors based on current root positions and multiplicities
     */
    updateVanHoeijFactorsFromRootData() {
        if (!this.rootData || !this.rootRegistry) return;

        const newFactors = [];
        const processedRoots = new Set();

        // Group roots by their actual current positions
        const rootGroups = new Map(); // position key -> array of root data

        this.rootData.forEach((data, idx) => {
            const currentRoot = this.roots[idx];
            const posKey = `${currentRoot.re.toFixed(10)},${currentRoot.im.toFixed(10)}`;

            if (!rootGroups.has(posKey)) {
                rootGroups.set(posKey, []);
            }
            rootGroups.get(posKey).push({ data, idx, root: currentRoot });
        });

        // Process each group of roots at the same position
        rootGroups.forEach((group, posKey) => {
            const rootValue = group[0].root.re || group[0].root.real || 0;
            const imagValue = group[0].root.im || group[0].root.imag || 0;

            // Create factor based on root type
            if (Math.abs(imagValue) < 1e-10) {
                // Real root - linear factor [1, -rootValue]
                // Add one factor for each root at this position
                for (let i = 0; i < group.length; i++) {
                    newFactors.push([1, -rootValue]);
                }
            } else {
                // Complex root - need to handle conjugate pairs properly
                // Only process once per conjugate pair
                let alreadyProcessed = false;
                group.forEach(item => {
                    if (processedRoots.has(item.data.id)) {
                        alreadyProcessed = true;
                    }
                });

                if (!alreadyProcessed) {
                    // Mark this group as processed
                    group.forEach(item => processedRoots.add(item.data.id));

                    // Find conjugate group if it exists
                    const conjugateData = group[0].data.conjugateId ?
                        this.rootData.find(d => d.id === group[0].data.conjugateId) : null;

                    if (conjugateData) {
                        processedRoots.add(conjugateData.id);

                        // ax² + bx + c from roots r and conj(r)
                        // (x - r)(x - conj(r)) = x² - (r + conj(r))x + r*conj(r)
                        // = x² - 2*Re(r)*x + |r|²
                        const a = 1;
                        const b = -2 * rootValue;
                        const c = rootValue * rootValue + imagValue * imagValue;

                        // Add one quadratic factor for each conjugate pair
                        for (let i = 0; i < group.length; i++) {
                            newFactors.push([a, b, c]);
                        }
                    }
                }
            }
        });

        this.vanHoeijFactors = newFactors;
        console.log('Updated Van Hoeij factors from root data:', newFactors);
    }
    
    updateAlgebraDisplays() {
        // Update both factor and expanded forms
        this.updateFactorForm();
        this.updateExpandedForm();
    }

    updateFactorForm() {
        console.log(`🔍 updateFactorForm called, isDragInProgress: ${this.isDragInProgress}`);
        console.log(`🕐 Timestamp: ${Date.now()}`);

        if (this.isDragInProgress) {
            // Show computing indicator during drag
            console.log('📝 Setting "Computing factors..." message');
            document.getElementById('factor-form-pro').textContent = 'Computing factors...';
            return;
        }

        // Update factor form with actual calculation
        console.log('📝 Calculating actual factor form');
        console.log('🧮 About to call generateFactorForm()');
        const factorForm = this.generateFactorForm();
        console.log('✅ Generated factor form:', factorForm);
        document.getElementById('factor-form-pro').textContent = factorForm;
        console.log('✅ Factor form display updated');
    }

    updateExpandedForm() {
        // Update expanded form - always use our corrected method
        const expandedForm = this.generateExpandedForm();
        document.getElementById('expanded-form-pro').textContent = expandedForm;

        // Mark that we've set the correct expanded form so real-graph doesn't override it
        this.expandedFormUpdated = true;

        // Update the real graph but don't let it override our expanded form
        if (this.realGraph) {
            // Temporarily disable the expanded form update in real-graph
            const originalMethod = this.realGraph.updateExpandedFormWithScaling;
            this.realGraph.updateExpandedFormWithScaling = () => {
                // Do nothing - we've already set the correct form
            };

            // Restore the method after a brief delay
            setTimeout(() => {
                this.realGraph.updateExpandedFormWithScaling = originalMethod;
            }, 100);
        }
    }
    
    generateFactorForm() {
        if (this.roots.length === 0) return 'p(x) = 1';

        // Use Van Hoeij factors if available
        if (this.vanHoeijFactors && this.vanHoeijFactors.length > 0) {
            return this.generateFactorFormFromAlgebraicFactors();
        }

        if (!this.originalCoefficients || this.originalCoefficients.length === 0) {
            return this.generateBasicFactorForm(); // Fallback to old method
        }

        // Get original leading coefficient
        const originalLeadingCoeff = this.originalCoefficients[0];
        console.log('Original leading coefficient:', originalLeadingCoeff);

        // Group roots and create factors, but separate quadratic and linear factors
        const quadraticFactors = [];
        const linearFactors = [];
        const processed = new Array(this.roots.length).fill(false);
        let leadingCoeffProduct = 1;

        for (let i = 0; i < this.roots.length; i++) {
            if (processed[i]) continue;

            const root = this.roots[i];
            const real = root.re || root.real || 0;
            const imag = root.im || root.imag || 0;

            if (Math.abs(imag) < 0.001) {
                // Real root - create linear factor
                let factor, rootValue;

                if (Math.abs(real) < 0.001) {
                    factor = 'x';
                    rootValue = 0;
                    leadingCoeffProduct *= 1;
                } else {
                    // Check for rational roots that would create integer coefficient factors
                    if (Math.abs(real - 2.5) < 0.001) {
                        // Root at 2.5 comes from factor (2x - 5)
                        factor = '(2x - 5)';
                        rootValue = 2.5;
                        leadingCoeffProduct *= 2;
                    } else if (real > 0) {
                        const roundedReal = this.roundToNiceValue(real, 1e-4);
                        factor = `(x - ${roundedReal})`;
                        rootValue = roundedReal;
                        leadingCoeffProduct *= 1;
                    } else {
                        // Negative root: format as (x + positive)
                        const roundedReal = this.roundToNiceValue(real, 1e-4);
                        factor = `(x + ${Math.abs(roundedReal)})`;
                        rootValue = roundedReal;
                        leadingCoeffProduct *= 1;
                    }
                }

                linearFactors.push({ factor, rootValue });
                processed[i] = true;
            } else {
                // Complex root - find its conjugate
                let conjugateIndex = -1;
                for (let j = i + 1; j < this.roots.length; j++) {
                    if (processed[j]) continue;
                    const otherRoot = this.roots[j];
                    const otherReal = otherRoot.re || otherRoot.real || 0;
                    const otherImag = otherRoot.im || otherRoot.imag || 0;

                    // Check if conjugate pair
                    if (Math.abs(otherReal - real) < 0.001 && Math.abs(otherImag + imag) < 0.001) {
                        conjugateIndex = j;
                        break;
                    }
                }

                if (conjugateIndex !== -1) {
                    // Create quadratic factor from conjugate pair
                    if (Math.abs(real) < 0.001 && Math.abs(Math.abs(imag) - 1) < 0.001) {
                        // Pure imaginary roots ±i give factor (x² + 1)
                        quadraticFactors.push('(x² + 1)');
                        leadingCoeffProduct *= 1;
                    } else {
                        // General complex conjugate pair
                        const tolerance = 1e-4;
                        const a = this.roundToNiceValue(real, tolerance);
                        const b = this.roundToNiceValue(Math.abs(imag), tolerance);
                        const bSquared = this.roundToNiceValue(b * b, tolerance);

                        // Convert to standard quadratic form: x² + bx + c
                        // From (x - a)² + b² = x² - 2ax + (a² + b²)
                        const coeffB = this.roundToNiceValue(-2 * a, tolerance);
                        const coeffC = this.roundToNiceValue(a * a + bSquared, tolerance);

                        if (Math.abs(a) < tolerance) {
                            // Real part is essentially zero: x² + c
                            quadraticFactors.push(`(x² + ${coeffC})`);
                        } else if (Math.abs(coeffB) < tolerance) {
                            // Linear coefficient is essentially zero: x² + c
                            quadraticFactors.push(`(x² + ${coeffC})`);
                        } else {
                            // General form: x² + bx + c
                            const bTerm = coeffB > 0 ? ` + ${coeffB}x` : ` - ${Math.abs(coeffB)}x`;
                            const cTerm = coeffC > 0 ? ` + ${coeffC}` : ` - ${Math.abs(coeffC)}`;
                            quadraticFactors.push(`(x²${bTerm}${cTerm})`);
                        }
                        leadingCoeffProduct *= 1;
                    }
                    processed[i] = true;
                    processed[conjugateIndex] = true;
                } else {
                    // Single complex root (shouldn't happen for real polynomials)
                    linearFactors.push({ factor: `(x - (${real} + ${imag}i))`, rootValue: real });
                    leadingCoeffProduct *= 1;
                    processed[i] = true;
                }
            }
        }

        // Sort linear factors by root value (left to right on number line)
        linearFactors.sort((a, b) => a.rootValue - b.rootValue);

        // Group linear factors by rootValue and count multiplicities
        const groupedLinearFactors = [];
        const tolerance = 1e-4;

        for (let i = 0; i < linearFactors.length; i++) {
            const currentFactor = linearFactors[i];
            let multiplicity = 1;

            // Count how many consecutive factors have the same root value
            while (i + multiplicity < linearFactors.length &&
                   Math.abs(linearFactors[i + multiplicity].rootValue - currentFactor.rootValue) < tolerance) {
                multiplicity++;
            }

            // Generate factor string with multiplicity
            let factorString;
            const rootValue = currentFactor.rootValue;

            if (Math.abs(rootValue) < tolerance) {
                // Root at 0
                factorString = multiplicity > 1 ? `x${PolynomialMath.formatSuperscript(multiplicity)}` : 'x';
            } else if (rootValue > 0) {
                // Positive root
                factorString = multiplicity > 1 ? `(x - ${rootValue})${PolynomialMath.formatSuperscript(multiplicity)}` : `(x - ${rootValue})`;
            } else {
                // Negative root
                factorString = multiplicity > 1 ? `(x + ${Math.abs(rootValue)})${PolynomialMath.formatSuperscript(multiplicity)}` : `(x + ${Math.abs(rootValue)})`;
            }

            groupedLinearFactors.push(factorString);

            // Skip the factors we've already counted
            i += multiplicity - 1;
        }

        // Combine factors: quadratic first, then grouped linear factors
        const allFactors = [...quadraticFactors, ...groupedLinearFactors];

        // Calculate scaling factor
        const scalingFactor = originalLeadingCoeff / leadingCoeffProduct;
        console.log('Leading coeff product:', leadingCoeffProduct, 'Scaling factor:', scalingFactor);

        // Build final factored form
        let factorString = 'p(x) = ';
        if (Math.abs(scalingFactor - 1) > 0.001) {
            factorString += `${scalingFactor}`;
        }
        factorString += allFactors.join('');

        return factorString;
    }

    generateBasicFactorForm() {
        // Fallback method - the original implementation
        let factorString = 'p(x) = ';

        this.roots.forEach((root, index) => {
            const real = root.re || root.real || 0;
            const imag = root.im || root.imag || 0;

            if (Math.abs(imag) < 0.001) {
                // Real root
                if (Math.abs(real) < 0.001) {
                    factorString += 'x';
                } else if (real > 0) {
                    factorString += `(x - ${real})`;
                } else {
                    factorString += `(x + ${Math.abs(real)})`;
                }
            } else {
                // Complex root
                factorString += `(x - (${real} + ${imag}i))`;
            }
        });

        return factorString;
    }

    generateFactorFormFromAlgebraicFactors() {
        console.log('Generating factor form from Van Hoeij factors:', this.vanHoeijFactors);

        // Group identical factors and count multiplicities
        const factorGroups = new Map();

        for (let factor of this.vanHoeijFactors) {
            const factorKey = JSON.stringify(factor);
            if (factorGroups.has(factorKey)) {
                factorGroups.get(factorKey).count++;
            } else {
                factorGroups.set(factorKey, { factor: factor, count: 1 });
            }
        }

        console.log('Factor groups with multiplicities:', Array.from(factorGroups.entries()));

        // Convert each factor group to display string
        const factorStrings = [];
        for (let [key, group] of factorGroups) {
            const factor = group.factor;
            const count = group.count;

            let factorStr = this.formatAlgebraicFactor(factor);

            if (count > 1) {
                factorStr += PolynomialMath.formatSuperscript(count);
            }

            factorStrings.push(factorStr);
        }

        return 'p(x) = ' + factorStrings.join('');
    }

    formatAlgebraicFactor(factor) {
        // Toggle for using new vs old formatting
        const useNewFactorCleaning = true; // Set to false to revert to old behavior

        if (useNewFactorCleaning) {
            // Use new factor cleaning approach
            try {
                if (!this.factorCleaner) {
                    this.factorCleaner = new FactorCleaner();
                    this.factorCleaner.debug = false; // Reduce logging in production
                }

                // Clean just this single factor
                const cleanedResult = this.factorCleaner.cleanFactors([factor]);

                // Extract just the factor part (remove "p(x) = ")
                const factorPart = cleanedResult.replace(/^p\(x\)\s*=\s*/, '');

                console.log(`🧹 Factor cleaning: [${factor.join(', ')}] → ${factorPart}`);
                console.log(`🔄 Old method would give: ${this.formatAlgebraicFactorLegacy(factor)}`);

                return factorPart;

            } catch (error) {
                console.error(`❌ Factor cleaning failed for [${factor.join(', ')}]: ${error.message}`);
                console.log(`🔄 Falling back to legacy method`);
                return this.formatAlgebraicFactorLegacy(factor);
            }
        } else {
            return this.formatAlgebraicFactorLegacy(factor);
        }
    }

    formatAlgebraicFactorLegacy(factor) {
        if (factor.length === 2) {
            // Linear factor [a, b] represents ax + b = 0, so factor is (ax + b)
            const a = factor[0];
            const b = factor[1];

            if (a === 1) {
                if (b === 0) return 'x';
                if (b > 0) return `(x + ${b})`;
                return `(x - ${Math.abs(b)})`;
            } else {
                // Non-monic linear factor
                if (b === 0) return `${a}x`;
                if (b > 0) return `(${a}x + ${b})`;
                return `(${a}x - ${Math.abs(b)})`;
            }
        } else if (factor.length === 3) {
            // Quadratic factor [a, b, c] represents ax² + bx + c
            const a = factor[0];
            const b = factor[1];
            const c = factor[2];

            let terms = [];

            // x² term
            if (a === 1) {
                terms.push('x²');
            } else if (a === -1) {
                terms.push('-x²');
            } else {
                terms.push(`${a}x²`);
            }

            // x term
            if (b !== 0) {
                if (b === 1) {
                    terms.push('+ x');
                } else if (b === -1) {
                    terms.push('- x');
                } else if (b > 0) {
                    terms.push(`+ ${b}x`);
                } else {
                    terms.push(`${b}x`);
                }
            }

            // constant term
            if (c !== 0) {
                if (c > 0) {
                    terms.push(`+ ${c}`);
                } else {
                    terms.push(`${c}`);
                }
            }

            return `(${terms.join(' ')})`;
        } else {
            // Higher degree factor - just show coefficients for now
            return `(${factor.join(', ')})`;
        }
    }

    generateExpandedForm() {
        // Use original coefficients if available, otherwise calculate from roots
        if (this.originalCoefficients && this.originalCoefficients.length > 0) {
            // originalCoefficients are in descending order
            // PolynomialMath.generateExpandedForm expects ascending order
            const ascendingCoeffs = [...this.originalCoefficients].reverse();
            return PolynomialMath.generateExpandedForm(ascendingCoeffs);
        }

        if (this.roots.length === 0) return 'p(x) = 1';

        // Fallback: Calculate coefficients from roots
        // PolynomialMath.rootsToCoefficients returns ascending order
        const ascendingCoeffs = PolynomialMath.rootsToCoefficients(this.roots);
        // generateExpandedForm expects ascending order, so we can pass directly
        return PolynomialMath.generateExpandedForm(ascendingCoeffs);
    }
    
    setupEventListeners() {
        // Reset view button (handled by controls.js)
        // Random polynomial button (handled by controls.js)  
        // Update polynomial button (handled by controls.js)
        
        // All event handling is now managed by controls.js
        console.log('Event listeners will be set up by controls.js');
    }
    
    // Method to set roots from coefficients (called by controls.js)
    setRootsFromCoefficients(coefficients) {
        console.log('Setting polynomial from coefficients:', coefficients);

        // Store the original coefficients for display purposes
        this.originalCoefficients = [...coefficients];

        // Update current degree
        this.currentDegree = coefficients.length - 1;

        // Find roots using Van Hoeij LLL
        console.log('Input coefficients (descending from UI):', coefficients);

        // PolynomialMath.findAllRoots expects ascending order
        const ascendingCoeffs = [...coefficients].reverse();
        console.log('Converted to ascending for PolynomialMath:', ascendingCoeffs);
        const result = PolynomialMath.findAllRoots(ascendingCoeffs);

        // Handle different return types
        let roots, vanHoeijFactors = null;
        let rootData = null; // Enhanced root information
        if (result && result.method === 'vanHoeij') {
            roots = result.roots;
            rootData = result.rootData; // Enhanced root data with multiplicities
            vanHoeijFactors = result.factors;
            console.log('Storing Van Hoeij factors for display:', vanHoeijFactors);
            console.log('Enhanced root data with multiplicities:', rootData);
        } else if (Array.isArray(result)) {
            roots = result; // Legacy array return
        } else {
            roots = []; // Fallback
        }

        // Store Van Hoeij factors and enhanced root data
        this.vanHoeijFactors = vanHoeijFactors;
        this.rootData = rootData; // Store for dragging and visualization

        // Initialize root registry if we have rootData
        if (rootData && rootData.length > 0) {
            this.rootRegistry.initializeFromData(rootData);
            console.log('🎯 Root registry initialized with enhanced data');
            this.rootRegistry.debugPrint();
        }

        // Convert to math.js format if available
        if (typeof math !== 'undefined') {
            this.roots = roots.map(root => math.complex(root.re, root.im));
        } else {
            this.roots = roots;
        }

        this.updateAllDisplays();
    }

    // Helper method to round roots to nice values for display
    roundToNiceValue(value, tolerance) {
        // Check if the value is close to an integer
        const rounded = Math.round(value);
        if (Math.abs(value - rounded) < tolerance) {
            return rounded;
        }

        // Check if the value is close to a simple fraction
        const commonFractions = [0.5, 1/3, 2/3, 0.25, 0.75, 1.5, 2.5];
        for (let frac of commonFractions) {
            if (Math.abs(value - frac) < tolerance) return frac;
            if (Math.abs(value + frac) < tolerance) return -frac;
        }

        // Return value rounded to reasonable precision
        return Math.round(value * 1000) / 1000;
    }

}

// Factor Cleaning Class - Converts Van Hoeij output to clean, readable factor form
class FactorCleaner {
    constructor() {
        this.debug = true;
        this.roundingTolerance = 1e-6;
        this.displayPrecision = 3;
    }

    log(message) {
        if (this.debug) {
            console.log('FactorCleaner:', message);
        }
    }

    cleanFactors(vanHoeijFactors) {
        this.log(`Input factors: ${JSON.stringify(vanHoeijFactors)}`);

        if (!vanHoeijFactors || vanHoeijFactors.length === 0) {
            return '1';
        }

        try {
            const standardForms = vanHoeijFactors.map(factor => this.parseFactorToStandardForm(factor));
            const groupedFactors = this.groupFactorsByMultiplicity(standardForms);
            const { factors, leadingCoeff } = this.extractLeadingCoefficient(groupedFactors);
            const displayString = this.generateDisplayString(leadingCoeff, factors);

            return displayString;

        } catch (error) {
            this.log(`Error: ${error.message}`);
            return `[Error: ${error.message}]`;
        }
    }

    parseFactorToStandardForm(factor) {
        if (!Array.isArray(factor) || factor.length === 0) {
            throw new Error(`Invalid factor format: ${JSON.stringify(factor)}`);
        }

        if (factor.length === 1) {
            return { type: 'constant', value: factor[0] };
        } else if (factor.length === 2) {
            const [a, b] = factor;
            if (Math.abs(a) < this.roundingTolerance) {
                throw new Error(`Linear factor has zero leading coefficient: [${a}, ${b}]`);
            }
            const root = -b / a;
            return {
                type: 'linear',
                coeff: a,
                root: this.roundToNiceValue(root)
            };
        } else if (factor.length === 3) {
            const [a, b, c] = factor;
            if (Math.abs(a) < this.roundingTolerance) {
                throw new Error(`Quadratic factor has zero leading coefficient: [${a}, ${b}, ${c}]`);
            }
            return {
                type: 'quadratic',
                coeff: a,
                linearCoeff: this.roundToNiceValue(b),
                constantCoeff: this.roundToNiceValue(c),
                splittable: false
            };
        } else {
            return {
                type: 'higher',
                coeffs: factor,
                degree: factor.length - 1
            };
        }
    }

    groupFactorsByMultiplicity(standardForms) {
        const groups = [];
        const tolerance = this.roundingTolerance;

        for (let form of standardForms) {
            let existingGroup = groups.find(group => this.factorsAreEqual(group.factor, form, tolerance));
            if (existingGroup) {
                existingGroup.multiplicity++;
            } else {
                groups.push({ factor: form, multiplicity: 1 });
            }
        }
        return groups;
    }

    factorsAreEqual(factor1, factor2, tolerance) {
        if (factor1.type !== factor2.type) return false;

        switch (factor1.type) {
            case 'constant':
                return Math.abs(factor1.value - factor2.value) < tolerance;
            case 'linear':
                return Math.abs(factor1.coeff - factor2.coeff) < tolerance &&
                       Math.abs(factor1.root - factor2.root) < tolerance;
            case 'quadratic':
                return Math.abs(factor1.coeff - factor2.coeff) < tolerance &&
                       Math.abs(factor1.linearCoeff - factor2.linearCoeff) < tolerance &&
                       Math.abs(factor1.constantCoeff - factor2.constantCoeff) < tolerance;
            default:
                if (factor1.coeffs.length !== factor2.coeffs.length) return false;
                return factor1.coeffs.every((coeff, i) =>
                    Math.abs(coeff - factor2.coeffs[i]) < tolerance
                );
        }
    }

    extractLeadingCoefficient(groupedFactors) {
        let overallLeadingCoeff = 1;
        const cleanedFactors = [];

        for (let group of groupedFactors) {
            const factor = group.factor;
            const multiplicity = group.multiplicity;

            if (factor.type === 'constant') {
                overallLeadingCoeff *= Math.pow(factor.value, multiplicity);
            } else if (factor.type === 'linear') {
                const leadingContribution = Math.pow(factor.coeff, multiplicity);
                overallLeadingCoeff *= leadingContribution;
                cleanedFactors.push({
                    type: 'linear',
                    root: factor.root,
                    multiplicity: multiplicity
                });
            } else if (factor.type === 'quadratic') {
                const leadingContribution = Math.pow(factor.coeff, multiplicity);
                overallLeadingCoeff *= leadingContribution;
                cleanedFactors.push({
                    type: 'quadratic',
                    linearCoeff: factor.linearCoeff / factor.coeff,
                    constantCoeff: factor.constantCoeff / factor.coeff,
                    multiplicity: multiplicity
                });
            } else {
                cleanedFactors.push({
                    type: 'higher',
                    coeffs: factor.coeffs,
                    multiplicity: multiplicity
                });
            }
        }

        return {
            factors: cleanedFactors,
            leadingCoeff: this.roundToNiceValue(overallLeadingCoeff)
        };
    }

    generateDisplayString(leadingCoeff, factors) {
        let result = '';

        // Handle very small leading coefficients
        if (Math.abs(leadingCoeff) < 1e-10) {
            leadingCoeff = 0;
        }

        // Add leading coefficient if not 1 (and not 0)
        if (Math.abs(leadingCoeff) > this.roundingTolerance) {
            if (Math.abs(leadingCoeff - 1) > this.roundingTolerance) {
                if (Math.abs(leadingCoeff + 1) < this.roundingTolerance) {
                    result += '-';
                } else {
                    result += this.formatNumber(leadingCoeff);
                }
            }
        }

        // Sort factors: linear by root value, then quadratic, then higher
        const sortedFactors = [...factors].sort((a, b) => {
            if (a.type !== b.type) {
                const typeOrder = { 'linear': 1, 'quadratic': 2, 'higher': 3 };
                return typeOrder[a.type] - typeOrder[b.type];
            }
            if (a.type === 'linear') {
                return a.root - b.root;
            }
            return 0;
        });

        // Generate factor strings
        for (let factor of sortedFactors) {
            result += this.formatFactor(factor);
        }

        // Handle edge cases
        if (result === '') {
            if (leadingCoeff === 0 && factors.length > 0) {
                result = '0';
                for (let factor of sortedFactors) {
                    result += this.formatFactor(factor);
                }
            } else {
                result = '1';
            }
        }

        return result;
    }

    formatFactor(factor) {
        switch (factor.type) {
            case 'linear':
                const root = factor.root;
                let factorStr;
                if (Math.abs(root) < this.roundingTolerance) {
                    factorStr = 'x';
                } else if (root > 0) {
                    factorStr = `(x - ${this.formatNumber(root)})`;
                } else {
                    factorStr = `(x + ${this.formatNumber(Math.abs(root))})`;
                }
                if (factor.multiplicity > 1) {
                    factorStr += this.formatSuperscript(factor.multiplicity);
                }
                return factorStr;

            case 'quadratic':
                const b = factor.linearCoeff;
                const c = factor.constantCoeff;
                let quadStr = '(x²';
                if (Math.abs(b) > this.roundingTolerance) {
                    if (b > 0) {
                        quadStr += ` + ${this.formatNumber(b)}x`;
                    } else {
                        quadStr += ` - ${this.formatNumber(Math.abs(b))}x`;
                    }
                }
                if (Math.abs(c) > this.roundingTolerance) {
                    if (c > 0) {
                        quadStr += ` + ${this.formatNumber(c)}`;
                    } else {
                        quadStr += ` - ${this.formatNumber(Math.abs(c))}`;
                    }
                }
                quadStr += ')';
                if (factor.multiplicity > 1) {
                    quadStr += this.formatSuperscript(factor.multiplicity);
                }
                return quadStr;

            default:
                let higherStr = `([${factor.coeffs.map(c => this.formatNumber(c)).join(', ')}])`;
                if (factor.multiplicity > 1) {
                    higherStr += this.formatSuperscript(factor.multiplicity);
                }
                return higherStr;
        }
    }

    roundToNiceValue(value) {
        const rounded = Math.round(value);
        if (Math.abs(value - rounded) < this.roundingTolerance) {
            return rounded;
        }
        const commonFractions = [
            [1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [1, 5], [2, 5], [3, 5], [4, 5]
        ];
        for (let [num, denom] of commonFractions) {
            const frac = num / denom;
            if (Math.abs(value - frac) < this.roundingTolerance) return frac;
            if (Math.abs(value + frac) < this.roundingTolerance) return -frac;
        }
        return Math.round(value * Math.pow(10, this.displayPrecision)) / Math.pow(10, this.displayPrecision);
    }

    formatNumber(value) {
        if (Math.abs(value - Math.round(value)) < this.roundingTolerance) {
            return Math.round(value).toString();
        }
        return value.toFixed(this.displayPrecision).replace(/\.?0+$/, '');
    }

    formatSuperscript(exp) {
        const superscriptMap = {
            '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
            '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹'
        };
        return exp.toString().split('').map(digit => superscriptMap[digit] || digit).join('');
    }
}

// Initialize the application when the page loads
document.addEventListener('DOMContentLoaded', () => {
    console.log('DOM Content Loaded - Starting initialization...');
    console.log('Math.js available?', typeof math !== 'undefined');
    console.log('Plotly available?', typeof Plotly !== 'undefined');
    
    window.polynomialExplorer = new PolynomialExplorer();
});

// Also try to initialize after a delay if needed
setTimeout(() => {
    if (!window.polynomialExplorer || !window.polynomialExplorer.isInitialized) {
        console.log('Backup initialization starting...');
        window.polynomialExplorer = new PolynomialExplorer();
    }
}, 1000);