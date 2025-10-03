// Polynomial Explorer Pro - Mathematical Engine
// Safe bridge to existing polynomial functionality without modifying original files

class ProPolynomialEngine {
    constructor() {
        this.isReady = false;
        this.polynomial = null;
        this.analysis = null;

        console.log('🔧 ProPolynomialEngine initializing...');
        this.init();
    }

    init() {
        // Verify required dependencies are available
        if (typeof PolynomialMath === 'undefined') {
            console.error('❌ PolynomialMath not available - ensure polynomial.js is loaded');
            return;
        }

        if (typeof VanHoeijLLL === 'undefined') {
            console.warn('⚠️ VanHoeijLLL not available - advanced factorization will be limited');
        }

        this.isReady = true;
        console.log('✅ ProPolynomialEngine ready');
    }

    // Parse coefficient input string into array
    parseCoefficients(input) {
        try {
            if (typeof input === 'string') {
                // Handle comma-separated input like "1, 0, -6, 11, -6"
                const parts = input.split(',').map(part => {
                    const trimmed = part.trim();
                    const num = parseFloat(trimmed);
                    if (isNaN(num)) {
                        throw new Error(`Invalid coefficient: "${trimmed}"`);
                    }
                    return num;
                });

                if (parts.length === 0) {
                    throw new Error('No coefficients provided');
                }

                return parts;
            } else if (Array.isArray(input)) {
                // Already an array - validate it
                const coeffs = input.map(c => {
                    const num = parseFloat(c);
                    if (isNaN(num)) {
                        throw new Error(`Invalid coefficient: ${c}`);
                    }
                    return num;
                });

                if (coeffs.length === 0) {
                    throw new Error('Empty coefficient array');
                }

                return coeffs;
            } else {
                throw new Error('Input must be string or array');
            }
        } catch (error) {
            console.error('Coefficient parsing error:', error);
            throw error;
        }
    }

    // Validate coefficients array
    validateCoefficients(coefficients) {
        if (!Array.isArray(coefficients) || coefficients.length === 0) {
            throw new Error('Coefficients must be a non-empty array');
        }

        // Check for leading zero (invalid polynomial)
        if (Math.abs(coefficients[0]) < 1e-12) {
            throw new Error('Leading coefficient cannot be zero');
        }

        // Check degree limits
        const degree = coefficients.length - 1;
        if (degree > 25) {
            throw new Error('Polynomial degree too high (max 25)');
        }

        return true;
    }

    // Create polynomial object from coefficients
    createPolynomial(coefficients) {
        try {
            const validatedCoeffs = this.validateCoefficients(coefficients);

            const polynomial = {
                coefficients: [...coefficients],
                degree: coefficients.length - 1,
                leadingCoeff: coefficients[0],
                constantTerm: coefficients[coefficients.length - 1],

                // Standard form string (for display)
                standardForm: PolynomialMath.generateExpandedForm(coefficients),

                // Mathematical properties
                isLinear: coefficients.length === 2,
                isQuadratic: coefficients.length === 3,
                isCubic: coefficients.length === 4,
                isQuartic: coefficients.length === 5
            };

            this.polynomial = polynomial;
            return polynomial;

        } catch (error) {
            console.error('Polynomial creation error:', error);
            throw error;
        }
    }

    // Comprehensive polynomial analysis
    async analyzePolynomial(coefficients) {
        try {
            console.log('🔍 Starting polynomial analysis...', coefficients);

            // Create polynomial object
            const polynomial = this.createPolynomial(coefficients);

            // Find all roots using existing proven algorithms
            console.log('🔍 Finding roots...');
            const roots = await this.findAllRoots(coefficients);

            // Generate factorization
            console.log('🔍 Generating factorization...');
            const factorization = await this.generateFactorization(coefficients, roots);

            // Compute derivative information
            console.log('🔍 Computing derivatives...');
            const derivatives = this.computeDerivatives(coefficients);

            // Generate graph points
            console.log('🔍 Generating graph data...');
            const graphData = this.generateGraphData(coefficients);

            // Create comprehensive analysis object
            const analysis = {
                polynomial: polynomial,
                roots: roots,
                factorization: factorization,
                derivatives: derivatives,
                graphData: graphData,

                // Analysis metadata
                timestamp: new Date().toISOString(),
                method: factorization.method || 'standard',
                computationTime: Date.now() - this.startTime
            };

            this.analysis = analysis;
            console.log('✅ Polynomial analysis complete');

            return analysis;

        } catch (error) {
            console.error('❌ Polynomial analysis failed:', error);
            throw error;
        }
    }

    // Find all roots using the existing proven methods
    async findAllRoots(coefficients) {
        this.startTime = Date.now();

        try {
            // First try Van Hoeij LLL for advanced cases
            if (coefficients.length > 4 && typeof VanHoeijLLL !== 'undefined') {
                console.log('🚀 Attempting Van Hoeij LLL factorization...');
                const vanHoeijRoots = PolynomialMath.tryVanHoeijRoots(coefficients);
                if (vanHoeijRoots && vanHoeijRoots.length > 0) {
                    console.log('✅ Van Hoeij LLL successful');
                    return {
                        roots: vanHoeijRoots,
                        method: 'van-hoeij-lll',
                        allReal: vanHoeijRoots.every(r => Math.abs(r.im || 0) < 1e-10)
                    };
                }
            }

            // Fallback to standard methods
            console.log('🔄 Using standard root finding...');
            const standardRoots = PolynomialMath.findAllRoots(coefficients);

            return {
                roots: standardRoots,
                method: 'standard',
                allReal: standardRoots.every(r => Math.abs(r.im || 0) < 1e-10)
            };

        } catch (error) {
            console.error('Root finding error:', error);
            // Return empty result rather than failing completely
            return {
                roots: [],
                method: 'failed',
                error: error.message,
                allReal: false
            };
        }
    }

    // Generate factorization display
    async generateFactorization(coefficients, rootData) {
        try {
            if (!rootData.roots || rootData.roots.length === 0) {
                return {
                    factored: 'Factorization not available',
                    method: 'none',
                    complete: false
                };
            }

            // Use existing coefficient reconstruction
            const reconstructed = PolynomialMath.rootsToCoefficients(rootData.roots);

            // Generate factored form string
            const factored = this.formatFactoredForm(rootData.roots, coefficients[0]);

            return {
                factored: factored,
                method: rootData.method,
                complete: rootData.roots.length === coefficients.length - 1,
                reconstructedCoeffs: reconstructed,
                leadingCoeff: coefficients[0]
            };

        } catch (error) {
            console.error('Factorization generation error:', error);
            return {
                factored: 'Factorization error',
                method: 'error',
                complete: false,
                error: error.message
            };
        }
    }

    // Format roots into factored form string
    formatFactoredForm(roots, leadingCoeff = 1) {
        if (!roots || roots.length === 0) {
            return `${leadingCoeff}`;
        }

        let factors = [];
        const processed = new Array(roots.length).fill(false);

        // Add leading coefficient if not 1
        let result = leadingCoeff === 1 ? '' : leadingCoeff.toString();

        for (let i = 0; i < roots.length; i++) {
            if (processed[i]) continue;

            const root = roots[i];
            const real = root.re || 0;
            const imag = root.im || 0;

            if (Math.abs(imag) < 1e-10) {
                // Real root
                const factor = real >= 0 ? `(x - ${real.toFixed(3)})` : `(x + ${Math.abs(real).toFixed(3)})`;
                factors.push(factor);
                processed[i] = true;
            } else {
                // Complex root - look for conjugate
                let foundConjugate = false;
                for (let j = i + 1; j < roots.length; j++) {
                    if (processed[j]) continue;

                    const other = roots[j];
                    const otherReal = other.re || 0;
                    const otherImag = other.im || 0;

                    if (Math.abs(otherReal - real) < 1e-10 && Math.abs(otherImag + imag) < 1e-10) {
                        // Found conjugate pair - create quadratic factor
                        const a = 1;
                        const b = -2 * real;
                        const c = real * real + imag * imag;

                        const factor = `(x² ${b >= 0 ? '+' : ''}${b.toFixed(3)}x ${c >= 0 ? '+' : ''}${c.toFixed(3)})`;
                        factors.push(factor);

                        processed[i] = true;
                        processed[j] = true;
                        foundConjugate = true;
                        break;
                    }
                }

                if (!foundConjugate) {
                    // Single complex root (shouldn't happen for real polynomials)
                    factors.push(`(x - (${real.toFixed(3)} + ${imag.toFixed(3)}i))`);
                    processed[i] = true;
                }
            }
        }

        return result + factors.join('');
    }

    // Compute derivatives
    computeDerivatives(coefficients) {
        try {
            const firstDerivative = PolynomialMath.getDerivativeCoefficients(coefficients);
            const secondDerivative = firstDerivative.length > 1 ?
                PolynomialMath.getDerivativeCoefficients(firstDerivative) : [0];

            return {
                first: {
                    coefficients: firstDerivative,
                    expanded: PolynomialMath.generateExpandedForm(firstDerivative)
                },
                second: {
                    coefficients: secondDerivative,
                    expanded: PolynomialMath.generateExpandedForm(secondDerivative)
                }
            };
        } catch (error) {
            console.error('Derivative computation error:', error);
            return {
                first: { coefficients: [0], expanded: '0' },
                second: { coefficients: [0], expanded: '0' }
            };
        }
    }

    // Generate graph data points
    generateGraphData(coefficients, xMin = -10, xMax = 10, numPoints = 1000) {
        try {
            return PolynomialMath.generatePolynomialPoints(coefficients, xMin, xMax, numPoints);
        } catch (error) {
            console.error('Graph data generation error:', error);
            return { x: [], y: [] };
        }
    }

    // Evaluate polynomial at specific point
    evaluate(x) {
        if (!this.polynomial) {
            throw new Error('No polynomial loaded');
        }
        return PolynomialMath.evaluatePolynomial(this.polynomial.coefficients, x);
    }

    // Get current polynomial
    getCurrentPolynomial() {
        return this.polynomial;
    }

    // Get current analysis
    getCurrentAnalysis() {
        return this.analysis;
    }

    // Clear current state
    clear() {
        this.polynomial = null;
        this.analysis = null;
    }
}

// Make globally available for Pro application
window.ProPolynomialEngine = ProPolynomialEngine;