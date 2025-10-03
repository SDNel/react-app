// Polynomial Mathematics Module
// Handles all polynomial calculations, root manipulation, and coefficient conversion

class PolynomialMath {
    
    // Convert array of complex roots to polynomial coefficients
    static rootsToCoefficients(roots) {
        console.log('Converting roots to coefficients...', roots);
        
        if (!roots || roots.length === 0) {
            return [1]; // p(x) = 1
        }
        
        // Start with polynomial p(x) = 1 (coefficient array: [1] in descending order)
        let coefficients = [1];
        
        // Group roots into processed set to handle conjugate pairs
        const processed = new Array(roots.length).fill(false);
        
        for (let i = 0; i < roots.length; i++) {
            if (processed[i]) continue;
            
            const root = roots[i];
            const rootReal = root.re || 0;
            const rootImag = root.im || 0;
            
            // Check if this is a real root (imaginary part ≈ 0)
            if (Math.abs(rootImag) < 1e-10) {
                // Real root: multiply by (x - root)
                coefficients = this.multiplyByLinearFactor(coefficients, root);
                processed[i] = true;
            } else {
                // Complex root: find its conjugate
                let conjugateIndex = -1;
                for (let j = i + 1; j < roots.length; j++) {
                    if (processed[j]) continue;
                    
                    const otherRoot = roots[j];
                    const otherReal = otherRoot.re || 0;
                    const otherImag = otherRoot.im || 0;
                    
                    // Check if this is the conjugate (same real, opposite imaginary)
                    if (Math.abs(otherReal - rootReal) < 1e-10 && 
                        Math.abs(otherImag + rootImag) < 1e-10) {
                        conjugateIndex = j;
                        break;
                    }
                }
                
                if (conjugateIndex >= 0) {
                    // Found conjugate pair: multiply by (x-a)² + b²
                    console.log(`Processing conjugate pair: ${rootReal} ± ${rootImag}i`);
                    coefficients = this.multiplyByConjugatePair(coefficients, rootReal, rootImag);
                    console.log(`After conjugate pair, coefficients:`, coefficients);
                    processed[i] = true;
                    processed[conjugateIndex] = true;
                } else {
                    // Isolated complex root (shouldn't happen for real polynomials, but handle it)
                    coefficients = this.multiplyByLinearFactor(coefficients, root);
                    processed[i] = true;
                }
            }
        }
        
        console.log('Final coefficients:', coefficients);
        return coefficients;
    }
    
    // Multiply polynomial by (x - root) where root has .re and .im properties
    static multiplyByLinearFactor(coefficients, root) {
        // Extract real and imaginary parts of the root
        const rootReal = root.re || 0;
        const rootImag = root.im || 0;
        
        // Create new coefficient array (one degree higher)
        const newCoeffs = new Array(coefficients.length + 1).fill(0);
        
        // Multiply by x: shifts all coefficients up one degree
        for (let i = 0; i < coefficients.length; i++) {
            newCoeffs[i + 1] += coefficients[i];
        }
        
        // Multiply by -root: (x - root) = x + (-root)
        for (let i = 0; i < coefficients.length; i++) {
            newCoeffs[i] += coefficients[i] * (-rootReal);
            // For complex roots, imaginary parts should cancel out in conjugate pairs
            // so we ignore the imaginary part for now (will be handled properly later)
        }
        
        return newCoeffs;
    }
    
    // Multiply polynomial by (x - (a + bi))(x - (a - bi)) = (x - a)² + b²
    static multiplyByConjugatePair(coefficients, a, b) {
        // (x - a)² + b² = x² - 2ax + (a² + b²)
        const quadraticCoeffs = [a*a + b*b, -2*a, 1]; // [constant, x, x²]
        
        // Multiply current polynomial by this quadratic
        const newCoeffs = new Array(coefficients.length + 2).fill(0);
        
        for (let i = 0; i < coefficients.length; i++) {
            for (let j = 0; j < quadraticCoeffs.length; j++) {
                newCoeffs[i + j] += coefficients[i] * quadraticCoeffs[j];
            }
        }
        
        return newCoeffs;
    }
    
    // Evaluate polynomial at given x value using Horner's method for numerical stability
    static evaluatePolynomial(coefficients, x) {
        if (!coefficients || coefficients.length === 0) return 0;
        
        // Use Horner's method: more numerically stable for high-degree polynomials
        // For polynomial a₀ + a₁x + a₂x² + ... + aₙxⁿ
        // Compute as a₀ + x(a₁ + x(a₂ + x(...)))
        
        let result = coefficients[coefficients.length - 1]; // Start with highest degree coefficient
        
        for (let i = coefficients.length - 2; i >= 0; i--) {
            result = result * x + coefficients[i];
        }
        
        return result;
    }
    
    // Calculate derivative coefficients
    static getDerivativeCoefficients(coefficients) {
        if (!coefficients || coefficients.length <= 1) {
            return [0]; // Derivative of constant is 0
        }
        
        const derivative = [];
        for (let i = 1; i < coefficients.length; i++) {
            derivative.push(i * coefficients[i]);
        }
        
        return derivative;
    }
    
    // Generate points for plotting polynomial
    static generatePolynomialPoints(coefficients, xMin, xMax, numPoints = 300) {
        const points = [];
        const step = (xMax - xMin) / (numPoints - 1);
        
        for (let i = 0; i < numPoints; i++) {
            const x = xMin + i * step;
            const y = this.evaluatePolynomial(coefficients, x);
            points.push({ x, y });
        }
        
        return points;
    }
    
    // Find real roots using numerical methods (simplified version)
    static findRealRoots(coefficients, xMin = -10, xMax = 10, tolerance = 1e-6) {
        const roots = [];
        const step = 0.1;
        
        // Simple sign-change detection for real roots
        let prevY = this.evaluatePolynomial(coefficients, xMin);
        
        for (let x = xMin + step; x <= xMax; x += step) {
            const y = this.evaluatePolynomial(coefficients, x);
            
            // Sign change detected - refine with bisection
            if (prevY * y < 0) {
                const root = this.bisectionMethod(coefficients, x - step, x, tolerance);
                if (root !== null) {
                    roots.push(root);
                }
            }
            
            prevY = y;
        }
        
        return roots;
    }
    
    // Bisection method for root refinement
    static bisectionMethod(coefficients, a, b, tolerance) {
        let left = a;
        let right = b;
        let iterations = 0;
        const maxIterations = 50;
        
        while (Math.abs(right - left) > tolerance && iterations < maxIterations) {
            const mid = (left + right) / 2;
            const midValue = this.evaluatePolynomial(coefficients, mid);
            const leftValue = this.evaluatePolynomial(coefficients, left);
            
            if (Math.abs(midValue) < tolerance) {
                return mid;
            }
            
            if (leftValue * midValue < 0) {
                right = mid;
            } else {
                left = mid;
            }
            
            iterations++;
        }
        
        return (left + right) / 2;
    }
    
    // Format coefficient for display
    static formatCoefficient(coeff, power, isFirst = false) {
        const roundedCoeff = typeof math !== 'undefined' ? math.round(coeff, 3) : Math.round(coeff * 1000) / 1000;
        
        
        if (Math.abs(roundedCoeff) < 1e-10) return '';
        
        let result = '';
        const absCoeff = Math.abs(roundedCoeff);
        const sign = roundedCoeff >= 0 ? '+' : '-';
        
        // Add sign (except for first term if positive)
        if (!isFirst) {
            result += ` ${sign} `;
        } else if (roundedCoeff < 0) {
            result += '-';
        }
        
        // Add coefficient value
        if (power === 0 || absCoeff !== 1) {
            result += absCoeff;
        }
        
        // Add variable and power
        if (power > 0) {
            result += 'x';
            if (power > 1) {
                result += this.formatSuperscript(power);
            }
        }
        
        return result;
    }
    
    // Convert number to superscript notation
    static formatSuperscript(num) {
        const superscriptMap = {
            '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
            '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹'
        };

        return num.toString().split('').map(digit => superscriptMap[digit] || digit).join('');
    }

    // Generate expanded form string from coefficients
    static generateExpandedForm(coefficients) {
        if (!coefficients || coefficients.length === 0) {
            return 'p(x) = 0';
        }

        let result = 'p(x) = ';
        let terms = [];

        // Process coefficients in ascending order (coefficients[0] is constant term)
        // We want to display from highest to lowest power, so process in reverse
        for (let i = coefficients.length - 1; i >= 0; i--) {
            const power = i; // Index directly corresponds to power in ascending order
            const term = this.formatCoefficient(coefficients[i], power, terms.length === 0);
            if (term) {
                terms.push(term);
            }
        }
        
        if (terms.length === 0) {
            return 'p(x) = 0';
        }
        
        result += terms.join('');
        
        return result;
    }
    
    // Find all complex roots from polynomial coefficients using Durand-Kerner method
    static findAllRoots(coefficients) {
        console.log('Finding roots for coefficients:', coefficients);
        
        if (!coefficients || coefficients.length === 0) {
            return [];
        }
        
        // Handle constant polynomial
        if (coefficients.length === 1) {
            return []; // Constant has no roots
        }
        
        // Handle linear polynomial: ax + b = 0 → x = -b/a
        if (coefficients.length === 2) {
            const [b, a] = coefficients; // [constant, x^1]
            if (Math.abs(a) < 1e-15) return []; // Not actually linear
            const root = -b / a;
            return [{ re: root, im: 0 }];
        }
        
        // Handle quadratic using quadratic formula
        if (coefficients.length === 3) {
            return this.solveQuadratic(coefficients);
        }
        
        // For higher degrees, try Durand-Kerner method first
        const durandKernerRoots = this.durandKerner(coefficients);
        
        // Check if Durand-Kerner succeeded based on convergence alone
        if (durandKernerRoots && durandKernerRoots.length > 0) {
            if (durandKernerRoots.converged) {
                console.log(`Durand-Kerner converged successfully to tolerance ${durandKernerRoots.finalTolerance} in ${durandKernerRoots.iterations} iterations`);
                return durandKernerRoots.roots;
            } else {
                console.log(`Durand-Kerner failed to converge: hit ${durandKernerRoots.iterations} iteration limit, final tolerance ${durandKernerRoots.finalTolerance}`);
                // Still return the roots but with clear warning
                return durandKernerRoots.roots;
            }
        }
        
        // Fallback to Van Hoeij LLL if Durand-Kerner failed
        console.log('Durand-Kerner failed or gave poor results, trying Van Hoeij LLL...');
        const vanHoeijResult = this.tryVanHoeijRoots(coefficients);
        if (vanHoeijResult && vanHoeijResult.roots && vanHoeijResult.roots.length > 0) {
            console.log('Van Hoeij LLL method successful');
            return vanHoeijResult;
        }
        
        // Final fallback: return whatever Durand-Kerner gave us
        console.log('Both methods had issues, using Durand-Kerner results as fallback');
        return durandKernerRoots?.roots || [];
    }
    
    // Solve quadratic equation ax² + bx + c = 0
    static solveQuadratic(coeffs) {
        const [c, b, a] = coeffs; // [constant, x^1, x^2]
        
        if (Math.abs(a) < 1e-15) {
            // Not actually quadratic, solve linear
            if (Math.abs(b) < 1e-15) return []; // No solution
            return [{ re: -c / b, im: 0 }];
        }
        
        const discriminant = b * b - 4 * a * c;
        
        if (discriminant >= 0) {
            // Real roots
            const sqrtD = Math.sqrt(discriminant);
            const root1 = (-b + sqrtD) / (2 * a);
            const root2 = (-b - sqrtD) / (2 * a);
            return [
                { re: root1, im: 0 },
                { re: root2, im: 0 }
            ];
        } else {
            // Complex roots
            const realPart = -b / (2 * a);
            const imagPart = Math.sqrt(-discriminant) / (2 * a);
            return [
                { re: realPart, im: imagPart },
                { re: realPart, im: -imagPart }
            ];
        }
    }
    
    // Durand-Kerner method for finding all roots of a polynomial
    static durandKerner(coefficients) {
        const degree = coefficients.length - 1;
        if (degree <= 0) return [];
        
        // Normalize polynomial (make leading coefficient 1)
        const leadingCoeff = coefficients[coefficients.length - 1];
        const normalizedCoeffs = coefficients.map(c => c / leadingCoeff);
        
        // Initial approximations (spread around unit circle)
        const roots = [];
        for (let k = 0; k < degree; k++) {
            const angle = 2 * Math.PI * k / degree + 0.4; // Small offset to avoid symmetry
            const radius = 0.4 + 0.9 * Math.random(); // Random radius between 0.4 and 1.3
            roots.push({
                re: radius * Math.cos(angle),
                im: radius * Math.sin(angle)
            });
        }
        
        // Iterate to convergence
        const maxIterations = 500;     // 5x increase for high multiplicities
        const tolerance = 1e-10;       // Relax from 1e-12 to 1e-10

        let converged = false;
        let finalTolerance = Infinity;
        let iterationsUsed = 0;

        for (let iter = 0; iter < maxIterations; iter++) {
            iterationsUsed = iter + 1;
            const newRoots = [];
            let maxChange = 0;
            
            for (let i = 0; i < degree; i++) {
                // Evaluate polynomial at roots[i]
                const pValue = this.evaluatePolynomialComplex(normalizedCoeffs, roots[i]);
                
                // Calculate denominator: product of (roots[i] - roots[j]) for all j ≠ i
                let denominator = { re: 1, im: 0 };
                for (let j = 0; j < degree; j++) {
                    if (j !== i) {
                        const diff = this.complexSubtract(roots[i], roots[j]);
                        denominator = this.complexMultiply(denominator, diff);
                    }
                }
                
                // Avoid division by zero
                if (this.complexMagnitude(denominator) < 1e-15) {
                    // Add small random perturbation
                    roots[i].re += (Math.random() - 0.5) * 1e-8;
                    roots[i].im += (Math.random() - 0.5) * 1e-8;
                    newRoots.push({ ...roots[i] });
                    continue;
                }
                
                // New approximation: roots[i] - P(roots[i]) / denominator
                const correction = this.complexDivide(pValue, denominator);
                const newRoot = this.complexSubtract(roots[i], correction);
                
                // Track maximum change for convergence test
                const change = this.complexMagnitude(correction);
                maxChange = Math.max(maxChange, change);
                
                newRoots.push(newRoot);
            }
            
            // Update roots
            for (let i = 0; i < degree; i++) {
                roots[i] = newRoots[i];
            }
            
            // Store final tolerance for reporting
            finalTolerance = maxChange;

            // Check convergence
            if (maxChange < tolerance) {
                console.log(`Converged after ${iter + 1} iterations`);
                converged = true;
                break;
            }
        }
        
        // Clean up roots (remove tiny imaginary parts for real roots)
        const cleanRoots = roots.map(root => ({
            re: Math.abs(root.im) < 1e-10 ? root.re : root.re,
            im: Math.abs(root.im) < 1e-10 ? 0 : root.im
        }));

        // Return object with convergence information
        return {
            roots: cleanRoots,
            converged: converged,
            iterations: iterationsUsed,
            finalTolerance: finalTolerance
        };
    }
    
    // Complex number operations
    static complexAdd(a, b) {
        return { re: a.re + b.re, im: a.im + b.im };
    }
    
    static complexSubtract(a, b) {
        return { re: a.re - b.re, im: a.im - b.im };
    }
    
    static complexMultiply(a, b) {
        return {
            re: a.re * b.re - a.im * b.im,
            im: a.re * b.im + a.im * b.re
        };
    }
    
    static complexDivide(a, b) {
        const denominator = b.re * b.re + b.im * b.im;
        if (denominator === 0) {
            return { re: Infinity, im: Infinity };
        }
        return {
            re: (a.re * b.re + a.im * b.im) / denominator,
            im: (a.im * b.re - a.re * b.im) / denominator
        };
    }
    
    static complexMagnitude(z) {
        return Math.sqrt(z.re * z.re + z.im * z.im);
    }
    
    // Evaluate polynomial with complex number
    static evaluatePolynomialComplex(coefficients, z) {
        if (!coefficients || coefficients.length === 0) {
            return { re: 0, im: 0 };
        }
        
        let result = { re: coefficients[0], im: 0 }; // Start with constant term
        let zPower = { re: 1, im: 0 }; // z^0 = 1
        
        // Add each term: coefficients[i] * z^i
        for (let i = 1; i < coefficients.length; i++) {
            zPower = this.complexMultiply(zPower, z); // z^i
            const term = this.complexMultiply({ re: coefficients[i], im: 0 }, zPower);
            result = this.complexAdd(result, term);
        }
        
        return result;
    }
    
    // Horizontal translation: p(x) → p(x - a)
    // This performs polynomial composition to get coefficients of p(x - a)
    static horizontalTranslation(coefficients, offset) {
        if (coefficients.length === 0) return [];
        
        console.log(`Horizontal translation: p(x) → p(x - ${offset.toFixed(3)})`);
        
        // We need to compute p(x - a) by expanding each term
        // p(x) = c₀ + c₁x + c₂x² + c₃x³ + ...
        // p(x - a) = c₀ + c₁(x - a) + c₂(x - a)² + c₃(x - a)³ + ...
        
        const degree = coefficients.length - 1;
        const newCoeffs = new Array(coefficients.length).fill(0);
        
        // For each original term cᵢxⁱ, expand (x - a)ⁱ and add to result
        for (let i = 0; i <= degree; i++) {
            if (coefficients[i] === 0) continue;
            
            // Expand (x - a)ⁱ using binomial theorem
            // (x - a)ⁱ = Σ(k=0 to i) C(i,k) * xᵏ * (-a)^(i-k)
            for (let k = 0; k <= i; k++) {
                const binomialCoeff = this.binomialCoefficient(i, k);
                const powerOfMinusA = Math.pow(-offset, i - k);
                const contribution = coefficients[i] * binomialCoeff * powerOfMinusA;
                newCoeffs[k] += contribution;
            }
        }
        
        console.log('Original coefficients:', coefficients);
        console.log('Translated coefficients:', newCoeffs);
        
        return newCoeffs;
    }
    
    // Calculate binomial coefficient C(n, k) = n! / (k! * (n-k)!)
    static binomialCoefficient(n, k) {
        if (k > n) return 0;
        if (k === 0 || k === n) return 1;
        
        // Use multiplicative formula to avoid large factorials
        let result = 1;
        for (let i = 0; i < k; i++) {
            result = result * (n - i) / (i + 1);
        }
        return result;
    }
    
    // Verify roots by checking if they actually solve the polynomial
    static verifyRoots(coefficients, roots, tolerance = 1e-6) {
        const verifiedRoots = [];
        
        for (let root of roots) {
            const value = this.evaluatePolynomialComplex(coefficients, root);
            const magnitude = Math.sqrt(value.re * value.re + value.im * value.im);
            
            if (magnitude < tolerance) {
                verifiedRoots.push(root);
            } else {
                console.log(`Root ${root.re} + ${root.im}i failed verification, |p(root)| = ${magnitude}`);
            }
        }
        
        return verifiedRoots;
    }
    
    // Try Van Hoeij LLL algorithm to find roots
    static tryVanHoeijRoots(coefficients) {
        try {
            if (typeof VanHoeijLLL === 'undefined') {
                console.warn('Van Hoeij LLL algorithm not available');
                return [];
            }

            // Van Hoeij expects highest degree first, but findAllRoots gets ascending order
            // So we need to reverse to descending order for Van Hoeij
            const vanHoeijCoeffs = [...coefficients].reverse();

            const vanHoeij = new VanHoeijLLL();
            const result = vanHoeij.factorPolynomial(vanHoeijCoeffs);

            if (result.success && result.factors && result.factors.length > 1) {
                console.log('Van Hoeij factorization successful:', result.factors);

                // Use enhanced root extraction with multiplicity tracking
                const extractionResult = this.extractRootsWithMultiplicity(result.factors);

                console.log('Extracted roots with multiplicities:', extractionResult);
                return {
                    roots: extractionResult.roots,
                    rootData: extractionResult.rootData, // Enhanced root information
                    factors: result.factors,
                    method: 'vanHoeij'
                };
            }

            console.log('Van Hoeij did not find factorization');
            return [];

        } catch (error) {
            console.error('Van Hoeij error:', error);
            return [];
        }
    }

    /**
     * Enhanced root extraction that preserves multiplicity and pairing information
     * @param {Array} factors - Array of polynomial factors from Van Hoeij
     * @returns {Object} Object containing roots array and enhanced rootData array
     */
    static extractRootsWithMultiplicity(factors) {
        console.log('🎯 ENHANCED ROOT EXTRACTION WITH MULTIPLICITY TRACKING');

        const roots = [];           // Simple root array for backward compatibility
        const rootData = [];        // Enhanced root data with multiplicity and pairing
        let rootIdCounter = 0;      // For assigning unique IDs

        // First pass: Count multiplicities of each unique factor
        const factorMap = new Map();
        for (const factor of factors) {
            const key = JSON.stringify(factor);
            factorMap.set(key, (factorMap.get(key) || 0) + 1);
        }

        console.log('📊 Factor multiplicities:', Array.from(factorMap.entries()));

        // Second pass: Extract roots from each unique factor with multiplicity
        for (const [factorKey, multiplicity] of factorMap) {
            const factor = JSON.parse(factorKey);

            if (factor.length === 2) {
                // Linear factor [a, b] represents ax + b = 0, so x = -b/a
                const rootValue = -factor[1] / factor[0];

                // Create multiple root entries for multiplicity
                for (let m = 0; m < multiplicity; m++) {
                    const id = `root_${rootIdCounter++}`;
                    const rootObj = { re: rootValue, im: 0 };

                    roots.push(rootObj);
                    rootData.push({
                        id: id,
                        value: { re: rootValue, im: 0 },
                        conjugateId: null,  // Real root has no conjugate
                        multiplicity: 1,    // Each instance has individual multiplicity 1
                        factorGroup: `factor_${factorKey}`, // Links roots from same factor
                        originalType: 'real',
                        totalMultiplicity: multiplicity // Total multiplicity of this root value
                    });
                }

                console.log(`   📍 Linear factor: (x - ${rootValue.toFixed(4)}) with multiplicity ${multiplicity}`);

            } else if (factor.length === 3) {
                // Quadratic factor [a, b, c] represents ax² + bx + c = 0
                // Coefficients are in descending order already
                const quadRoots = this.solveQuadratic([factor[2], factor[1], factor[0]]); // Convert to ascending

                if (quadRoots.length === 2) {
                    // Check if roots are complex conjugates
                    const isComplexPair = Math.abs(quadRoots[0].im) > 1e-10;

                    // Create multiple pairs for multiplicity
                    for (let m = 0; m < multiplicity; m++) {
                        const id1 = `root_${rootIdCounter++}`;
                        const id2 = `root_${rootIdCounter++}`;

                        roots.push(quadRoots[0]);
                        roots.push(quadRoots[1]);

                        if (isComplexPair) {
                            // Complex conjugate pair
                            rootData.push({
                                id: id1,
                                value: quadRoots[0],
                                conjugateId: id2,
                                multiplicity: 1,
                                factorGroup: `factor_${factorKey}`,
                                originalType: 'complex',
                                totalMultiplicity: multiplicity
                            });
                            rootData.push({
                                id: id2,
                                value: quadRoots[1],
                                conjugateId: id1,
                                multiplicity: 1,
                                factorGroup: `factor_${factorKey}`,
                                originalType: 'complex',
                                totalMultiplicity: multiplicity
                            });

                            console.log(`   📍 Complex pair: ${quadRoots[0].re.toFixed(4)} ± ${Math.abs(quadRoots[0].im).toFixed(4)}i with multiplicity ${multiplicity}`);
                        } else {
                            // Two real roots
                            rootData.push({
                                id: id1,
                                value: quadRoots[0],
                                conjugateId: null,
                                multiplicity: 1,
                                factorGroup: `factor_${factorKey}`,
                                originalType: 'real',
                                totalMultiplicity: multiplicity
                            });
                            rootData.push({
                                id: id2,
                                value: quadRoots[1],
                                conjugateId: null,
                                multiplicity: 1,
                                factorGroup: `factor_${factorKey}`,
                                originalType: 'real',
                                totalMultiplicity: multiplicity
                            });

                            console.log(`   📍 Two real roots: ${quadRoots[0].re.toFixed(4)} and ${quadRoots[1].re.toFixed(4)} with multiplicity ${multiplicity}`);
                        }
                    }
                }

            } else if (factor.length > 3) {
                // Higher degree factor - need to find roots numerically
                console.log(`   🔧 Higher degree factor (degree ${factor.length - 1}), using numerical methods...`);

                // Convert to ascending order for numerical root finding
                const ascendingCoeffs = [...factor].reverse();
                const numRoots = this.durandKerner(ascendingCoeffs);

                if (numRoots && numRoots.roots) {
                    // Process the numerical roots
                    const processedIndices = new Set();

                    for (let i = 0; i < numRoots.roots.length; i++) {
                        if (processedIndices.has(i)) continue;

                        const root = numRoots.roots[i];
                        const isReal = Math.abs(root.im) < 1e-10;

                        if (isReal) {
                            // Real root
                            for (let m = 0; m < multiplicity; m++) {
                                const id = `root_${rootIdCounter++}`;
                                roots.push({ re: root.re, im: 0 });
                                rootData.push({
                                    id: id,
                                    value: { re: root.re, im: 0 },
                                    conjugateId: null,
                                    multiplicity: 1,
                                    factorGroup: `factor_${factorKey}`,
                                    originalType: 'real',
                                    totalMultiplicity: multiplicity
                                });
                            }
                            processedIndices.add(i);
                        } else {
                            // Look for conjugate
                            let conjugateIdx = -1;
                            for (let j = i + 1; j < numRoots.roots.length; j++) {
                                const other = numRoots.roots[j];
                                if (Math.abs(other.re - root.re) < 1e-10 &&
                                    Math.abs(other.im + root.im) < 1e-10) {
                                    conjugateIdx = j;
                                    break;
                                }
                            }

                            if (conjugateIdx >= 0) {
                                // Found conjugate pair
                                for (let m = 0; m < multiplicity; m++) {
                                    const id1 = `root_${rootIdCounter++}`;
                                    const id2 = `root_${rootIdCounter++}`;

                                    roots.push(root);
                                    roots.push(numRoots.roots[conjugateIdx]);

                                    rootData.push({
                                        id: id1,
                                        value: root,
                                        conjugateId: id2,
                                        multiplicity: 1,
                                        factorGroup: `factor_${factorKey}`,
                                        originalType: 'complex',
                                        totalMultiplicity: multiplicity
                                    });
                                    rootData.push({
                                        id: id2,
                                        value: numRoots.roots[conjugateIdx],
                                        conjugateId: id1,
                                        multiplicity: 1,
                                        factorGroup: `factor_${factorKey}`,
                                        originalType: 'complex',
                                        totalMultiplicity: multiplicity
                                    });
                                }
                                processedIndices.add(i);
                                processedIndices.add(conjugateIdx);
                            }
                        }
                    }
                }
            }
        }

        console.log(`✅ Extracted ${roots.length} total roots (with multiplicities)`);
        console.log(`📋 Root data with ${rootData.length} enhanced entries`);

        return {
            roots: roots,
            rootData: rootData
        };
    }
}

// Make available globally
window.PolynomialMath = PolynomialMath;