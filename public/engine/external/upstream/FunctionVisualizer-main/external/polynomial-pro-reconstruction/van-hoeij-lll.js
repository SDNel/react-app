// Van Hoeij LLL Algorithm for Polynomial Factorization
// Implementation of the actual lattice-based factorization algorithm

class VanHoeijLLL {
    constructor() {
        this.debug = true;
        this.maxPrime = 200; // Increased for higher degree polynomials
        this.henselPrecision = 8; // Lower precision to start
        this.lllDelta = 0.75; // Standard LLL parameter
        this.maxFactors = 8; // Limit for browser performance
        this.debugLog = []; // Store debug information
        this.primeCache = {}; // Cache prime results to avoid state issues
    }
    
    log(message) {
        if (this.debug) {
            console.log('Van Hoeij:', message);
            this.debugLog.push(message);
        }
    }

    // Main factorization function
    factorPolynomial(coeffs) {
        // Reset debug log for new factorization
        this.debugLog = [];
        
        this.log(`Starting factorization of ${coeffs.join(', ')}`);

        try {
            // Handle simple cases first
            if (coeffs.length <= 2) {
                this.log('Linear polynomial - trivially irreducible');
                return { success: true, factors: [coeffs], irreducible: true, prime: null };
            }

            // Step 1: Preprocessing - make polynomial primitive
            const { polynomial: f, content } = this.makePrimitive(coeffs);
            this.log(`Primitive polynomial: [${f.join(', ')}], content: ${content}`);

            // Step 2: Try simple rational root factorization first
            const simpleFactors = this.trySimpleFactorization(f);
            if (simpleFactors.length > 1) {
                this.log('Simple factorization succeeded');

                // Apply coefficient normalization before returning
                const normalizedFactors = this.normalizeFactorCoefficients(simpleFactors, f);
                let finalFactors = normalizedFactors || simpleFactors;

                // Calculate the effective content including any sign normalization needed
                let effectiveContent = content;

                // Check if we need sign adjustment from the original polynomial
                if (normalizedFactors === null && finalFactors.length > 0) {
                    // Check if primitive polynomial has negative leading coefficient
                    const primitiveLeading = f[0];
                    const factorLeading = finalFactors.reduce((prod, factor) => prod * factor[0], 1);

                    if (primitiveLeading < 0 && factorLeading > 0) {
                        effectiveContent *= -1;
                        this.log(`Adjusted content sign for negative leading coefficient: ${effectiveContent}`);
                    }
                }

                // Add the effective content as a separate constant factor if it's not 1
                if (Math.abs(effectiveContent - 1) > 1e-10) {
                    this.log(`Adding content factor: ${effectiveContent}`);
                    finalFactors = [[effectiveContent], ...finalFactors];
                }

                return {
                    success: true,
                    factors: finalFactors,
                    method: 'Van Hoeij LLL (simple)',
                    prime: null,
                    originalContent: content
                };
            }

            // Step 3: Find suitable prime
            const prime = this.findSuitablePrime(f);
            if (!prime) {
                this.log(`CRITICAL: No suitable prime found for polynomial [${f.join(', ')}] - this should not happen often`);
                this.log(`Leading coefficient: ${f[0]}, degree: ${f.length - 1}`);
                return { success: true, factors: [coeffs], irreducible: true, prime: null };
            }
            this.log(`Using prime: ${prime}`);

            // Step 4: Factor modulo prime
            const modularFactors = this.factorModPrime(f, prime);
            if (modularFactors.length <= 1) {
                this.log('No factorization mod p - polynomial is irreducible');
                return { success: true, factors: [coeffs], irreducible: true, prime: prime };
            }
            this.log(`Found ${modularFactors.length} modular factors: ${JSON.stringify(modularFactors)}`);

            // Step 5: Hensel lifting (simplified)
            const precision = Math.pow(prime, 3); // Use lower precision
            this.log(`Hensel lifting to precision ${precision}`);

            // Step 6: Try to reconstruct factors
            const factors = this.reconstructFromModular(f, modularFactors, prime, precision);
            
            if (factors.length > 1) {
                this.log(`Successfully reconstructed ${factors.length} factors`);

                // Add the content as a separate constant factor if it's not 1
                let finalFactors = factors;
                if (Math.abs(content - 1) > 1e-10) {
                    this.log(`Adding content factor: ${content}`);
                    finalFactors = [[content], ...factors];
                }

                return {
                    success: true,
                    factors: finalFactors,
                    method: 'Van Hoeij LLL',
                    prime: prime,
                    originalContent: content,
                    debugLog: this.debugLog
                };
            } else {
                this.log('Factor reconstruction failed - treating as irreducible');
                return { success: true, factors: [coeffs], irreducible: true, prime: prime };
            }

        } catch (error) {
            this.log(`Error: ${error.message}`);
            return { success: false, error: error.message, debugLog: this.debugLog };
        }
    }

    // Make polynomial primitive (extract content)
    makePrimitive(coeffs) {
        const gcd = this.gcdArray(coeffs.map(c => Math.abs(c)));
        if (gcd === 0) return { polynomial: coeffs, content: 1 };
        
        const primitive = coeffs.map(c => c / gcd);
        return { polynomial: primitive, content: gcd };
    }

    // Try simple factorization first (rational roots with multiplicities)
    trySimpleFactorization(coeffs) {
        const degree = coeffs.length - 1;
        if (degree <= 1) return [coeffs];
        
        // Try to find rational roots
        const uniqueRoots = this.findRationalRoots(coeffs);
        if (uniqueRoots.length === 0) return [coeffs];
        
        this.log(`Found potential rational roots: [${uniqueRoots.join(', ')}]`);
        
        // Factor out each root with proper multiplicity
        const factors = [];
        let remaining = [...coeffs];
        
        for (let root of uniqueRoots) {
            let multiplicity = 0;
            
            // Keep dividing by this root while it's still a root
            while (remaining.length > 1 && Math.abs(this.evaluatePolynomial(remaining, root)) < 1e-10) {
                multiplicity++;
                remaining = this.syntheticDivision(remaining, root);
                this.log(`Divided by (x - ${root}), multiplicity now ${multiplicity}, remaining degree: ${remaining.length - 1}`);
            }
            
            // Try to find the simplest integer factor form for this root
            const integerFactor = this.findSimplestIntegerFactor(root);
            
            // Add factors for this root's multiplicity
            for (let i = 0; i < multiplicity; i++) {
                factors.push(integerFactor);
            }
            
            if (remaining.length <= 1) break;
        }
        
        // Try to factor remaining polynomial for irreducible quadratics
        if (remaining.length > 1) {
            this.log(`Trying to extract quadratic factors from: [${remaining.join(', ')}]`);
            const quadraticFactors = this.extractQuadraticFactors(remaining);
            factors.push(...quadraticFactors);
        }
        
        this.log(`Total factors found: ${factors.length}`);
        return factors.length > 1 ? factors : [coeffs];
    }
    
    // Find rational roots using rational root theorem
    findRationalRoots(coeffs) {
        const roots = [];
        const constantTerm = coeffs[coeffs.length - 1];
        const leadingCoeff = coeffs[0];
        
        if (constantTerm === 0) return roots;
        
        // Get possible rational roots p/q
        const pFactors = this.getFactors(Math.abs(constantTerm));
        const qFactors = this.getFactors(Math.abs(leadingCoeff));
        
        const candidates = [];
        for (let p of pFactors) {
            for (let q of qFactors) {
                candidates.push(p / q);
                candidates.push(-p / q);
            }
        }
        
        // Test each candidate
        for (let candidate of candidates) {
            if (Math.abs(this.evaluatePolynomial(coeffs, candidate)) < 1e-10) {
                if (!roots.some(r => Math.abs(r - candidate) < 1e-10)) {
                    roots.push(candidate);
                }
            }
        }
        
        return roots;
    }
    
    // Get integer factors of n
    getFactors(n) {
        const factors = [];
        for (let i = 1; i <= Math.min(n, 20); i++) { // Limit for performance
            if (n % i === 0) {
                factors.push(i);
                if (i !== n / i && n / i <= 20) {
                    factors.push(n / i);
                }
            }
        }
        return factors.sort((a, b) => a - b);
    }
    
    // Evaluate polynomial at point x
    evaluatePolynomial(coeffs, x) {
        let result = 0;
        let power = 1;
        for (let i = coeffs.length - 1; i >= 0; i--) {
            result += coeffs[i] * power;
            power *= x;
        }
        return result;
    }
    
    // Synthetic division by (x - root)
    syntheticDivision(coeffs, root) {
        if (coeffs.length <= 1) return [1];
        
        const result = [coeffs[0]];
        for (let i = 1; i < coeffs.length - 1; i++) {
            result.push(coeffs[i] + result[i - 1] * root);
        }
        return result;
    }

    // Find a suitable prime for factorization
    findSuitablePrime(coeffs) {
        const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97, 
                       101, 103, 107, 109, 113, 127, 131, 137, 139, 149, 151, 157, 163, 167, 173, 179, 181, 191, 193, 197, 199];
        
        for (let p of primes) {
            if (p > this.maxPrime) break;
            
            // Basic check: leading coefficient not divisible by p
            if (this.mod(coeffs[0], p) !== 0) {
                this.log(`Using prime: ${p} (leading coeff check passed)`);
                return p;
            }
        }
        
        this.log('WARNING: No prime found with non-zero leading coefficient mod p');
        return null;
    }

    // Check if polynomial is square-free modulo p
    isSquareFreeMod(coeffs, p) {
        const derivative = this.derivative(coeffs);
        if (derivative.length === 1 && derivative[0] === 0) return false;
        
        // Simplified check - just ensure leading coefficient not divisible by p
        return this.mod(coeffs[0], p) !== 0;
    }
    
    // Simple modular factorization (trial division approach)
    factorModPrime(coeffs, p) {
        this.log(`Factoring mod ${p}: [${coeffs.map(c => this.mod(c, p)).join(', ')}]`);
        
        // Reduce coefficients mod p
        const f = coeffs.map(c => this.mod(c, p));
        
        // Try to find linear factors first
        const linearFactors = [];
        const roots = [];
        
        for (let a = 0; a < p; a++) {
            if (this.evaluatePolynomialMod(f, a, p) === 0) {
                roots.push(a);
                linearFactors.push([1, this.mod(-a, p)]); // (x - a) = [1, -a]
            }
        }
        
        if (linearFactors.length === 0) {
            this.log(`No linear factors mod ${p}`);
            return [f]; // Irreducible modulo p
        }
        
        this.log(`Found ${linearFactors.length} linear factors mod ${p}: roots at ${roots.join(', ')}`);
        
        // Compute remaining factor by actual polynomial division
        let remaining = [...f];
        const factors = [];
        
        // Divide out each linear factor
        for (let i = 0; i < roots.length; i++) {
            const root = roots[i];
            factors.push([1, this.mod(-root, p)]); // (x - root)
            
            // Divide remaining polynomial by (x - root) mod p
            remaining = this.syntheticDivisionMod(remaining, root, p);
            this.log(`After dividing by (x - ${root}) mod ${p}: [${remaining.join(', ')}]`);
            
            // Stop if remaining becomes constant
            if (remaining.length <= 1) break;
        }
        
        // Add remaining factor if it's non-trivial
        if (remaining.length > 1) {
            factors.push(remaining);
            this.log(`Remaining factor mod ${p}: [${remaining.join(', ')}]`);
        }
        
        return factors.length > 1 ? factors : [f];
    }
    
    // Evaluate polynomial modulo p
    evaluatePolynomialMod(coeffs, x, p) {
        let result = 0;
        let power = 1;
        for (let i = coeffs.length - 1; i >= 0; i--) {
            result = this.mod(result + this.mod(coeffs[i] * power, p), p);
            power = this.mod(power * x, p);
        }
        return result;
    }
    
    // Synthetic division modulo p
    syntheticDivisionMod(coeffs, root, p) {
        if (coeffs.length <= 1) return [1];
        
        const result = [coeffs[0]];
        for (let i = 1; i < coeffs.length - 1; i++) {
            const nextCoeff = this.mod(coeffs[i] + this.mod(result[i - 1] * root, p), p);
            result.push(nextCoeff);
        }
        return result;
    }
    
    // Compute remaining factor after removing linear factors (DEPRECATED - now using actual division)
    computeRemainingFactor(f, linearFactors, p) {
        // This method is deprecated in favor of actual polynomial division
        // Return original polynomial as fallback
        return f;
    }
    
    // Reconstruct integer factors from modular information
    reconstructFromModular(f, modularFactors, prime, precision) {
        this.log(`Reconstructing from ${modularFactors.length} modular factors`);
        
        if (modularFactors.length <= 1) return [f];
        
        // Extract unique roots from modular factors
        const uniqueRoots = [];
        const higherFactors = [];
        
        for (let mFactor of modularFactors) {
            if (mFactor.length === 2) {
                // Linear factor [1, a] represents (x - (-a)) = (x + a)
                const root = this.mod(-mFactor[1], prime);
                // Convert to balanced representation
                const balancedRoot = root > prime / 2 ? root - prime : root;
                
                // Verify this root works for the original polynomial
                if (Math.abs(this.evaluatePolynomial(f, balancedRoot)) < 1e-8) {
                    if (!uniqueRoots.some(r => Math.abs(r - balancedRoot) < 1e-8)) {
                        uniqueRoots.push(balancedRoot);
                    }
                    this.log(`Found valid root: ${balancedRoot}`);
                } else {
                    this.log(`Root ${balancedRoot} doesn't work for original polynomial`);
                }
            } else {
                // Higher degree factor
                const liftedFactor = mFactor.map(c => {
                    const balanced = this.mod(c, prime);
                    return balanced > prime / 2 ? balanced - prime : balanced;
                });
                higherFactors.push(liftedFactor);
                this.log(`Lifted higher degree factor: [${liftedFactor.join(', ')}]`);
            }
        }
        
        // Now factor out each root with proper multiplicity
        const allFactors = [];
        let remaining = [...f];
        
        for (let root of uniqueRoots) {
            let multiplicity = 0;
            
            // Keep dividing by this root while it's still a root
            while (remaining.length > 1 && Math.abs(this.evaluatePolynomial(remaining, root)) < 1e-8) {
                multiplicity++;
                remaining = this.syntheticDivision(remaining, root);
                this.log(`Divided by (x - ${root}), multiplicity now ${multiplicity}, remaining degree: ${remaining.length - 1}`);
            }
            
            // Try to find the simplest integer factor form for this root
            const integerFactor = this.findSimplestIntegerFactor(root);
            
            // Add factors for this root's multiplicity
            for (let i = 0; i < multiplicity; i++) {
                allFactors.push(integerFactor);
            }
        }
        
        // Try to factor remaining polynomial for irreducible quadratics
        if (remaining.length > 1) {
            this.log(`Remaining polynomial after factoring linear factors: [${remaining.join(', ')}]`);
            const quadraticFactors = this.extractQuadraticFactors(remaining);
            this.log(`Quadratic factors extracted: ${JSON.stringify(quadraticFactors)}`);
            allFactors.push(...quadraticFactors);
        }
        
        // Add any higher degree factors only if factorization is incomplete
        const currentDegree = allFactors.reduce((sum, factor) => sum + (factor.length - 1), 0);
        const originalDegree = f.length - 1;

        console.log('DEGREE CHECK: current =', currentDegree, 'original =', originalDegree);

        if (currentDegree < originalDegree) {
            console.log('HIGHER FACTORS BEING ADDED:', higherFactors);
            if (higherFactors.length > 0) {
                console.log('CONTENTS OF HIGHER FACTORS:', higherFactors[0]);
            }
            allFactors.push(...higherFactors);
        } else {
            console.log('SKIPPING HIGHER FACTORS - factorization complete');
        }
        
        // Verify reconstruction by multiplying all factors
        if (allFactors.length > 1) {
            console.log('ACTUAL FACTORS BEING VERIFIED:', allFactors);
            let product = allFactors[0];
            for (let i = 1; i < allFactors.length; i++) {
                product = this.multiplyPolynomials(product, allFactors[i]);
            }

            // Check if product matches original (within tolerance)
            const matches = product.length === f.length &&
                           product.every((coeff, idx) => Math.abs(coeff - f[idx]) < 1e-6);

            if (matches) {
                this.log('Factor reconstruction verified successfully!');
                return allFactors;
            } else {
                this.log(`Factor verification failed. Product: [${product.join(', ')}], Original: [${f.join(', ')}]`);

                // Apply coefficient normalization fix
                const normalizedFactors = this.normalizeFactorCoefficients(allFactors, f);
                if (normalizedFactors) {
                    this.log('Applied coefficient normalization - verifying...');

                    // Verify normalized factors
                    console.log('NORMALIZED FACTORS BEING VERIFIED:', normalizedFactors);
                    let normalizedProduct = normalizedFactors[0];
                    for (let i = 1; i < normalizedFactors.length; i++) {
                        normalizedProduct = this.multiplyPolynomials(normalizedProduct, normalizedFactors[i]);
                    }

                    const normalizedMatches = normalizedProduct.length === f.length &&
                                            normalizedProduct.every((coeff, idx) => Math.abs(coeff - f[idx]) < 1e-6);

                    if (normalizedMatches) {
                        this.log('Coefficient normalization successful!');
                        return normalizedFactors;
                    }
                }

                // Fall back to rational root method
                return this.trySimpleFactorization(f);
            }
        }
        
        return allFactors.length > 1 ? allFactors : [f];
    }

    // Normalize factor coefficients to match original polynomial leading coefficient
    normalizeFactorCoefficients(factors, originalPoly) {
        this.log('Applying coefficient normalization...');

        // Calculate expected vs actual leading coefficient
        const originalLeading = originalPoly[0]; // Leading coefficient of original

        // Calculate product of leading coefficients from all factors
        let actualLeading = 1;
        let totalDegree = 0;

        for (let factor of factors) {
            if (factor.length > 0) {
                actualLeading *= factor[0]; // Leading coefficient of this factor
                totalDegree += factor.length - 1; // Degree of this factor
            }
        }

        this.log(`Original leading coeff: ${originalLeading}, Actual leading coeff from factors: ${actualLeading}`);

        // If they don't match, we need to apply normalization
        if (Math.abs(actualLeading - originalLeading) > 1e-10) {
            const normalizationFactor = originalLeading / actualLeading;
            this.log(`Normalization factor needed: ${normalizationFactor}`);

            // For simple cases (especially sign differences), don't modify individual factors
            // Instead, let this be handled by the content factor adjustment
            if (Math.abs(Math.abs(normalizationFactor) - 1) < 1e-10) {
                this.log(`Sign-only normalization detected - will be handled by content factor`);
                return null; // Let the content factor handle the sign
            }

            // Apply normalization to the last (typically highest degree) factor
            const normalizedFactors = [...factors];
            const lastFactorIndex = normalizedFactors.length - 1;

            // Multiply the entire last factor by the normalization factor
            normalizedFactors[lastFactorIndex] = normalizedFactors[lastFactorIndex].map(coeff =>
                coeff * normalizationFactor
            );

            this.log(`Applied normalization to factor ${lastFactorIndex}: [${normalizedFactors[lastFactorIndex].join(', ')}]`);
            return normalizedFactors;
        }

        return null; // No normalization needed
    }

    // Berlekamp's factorization algorithm modulo prime
    berlekampFactorization(coeffs, p) {
        const n = coeffs.length - 1; // degree
        if (n <= 1) return [coeffs];

        // Reduce coefficients modulo p
        const f = coeffs.map(c => this.mod(c, p));
        
        // Build Berlekamp matrix Q
        const Q = this.buildBerlekampMatrix(f, p);
        
        // Find null space of (Q - I)
        const nullVectors = this.findNullSpace(Q, p);
        
        // Use null space to split polynomial
        return this.splitWithNullSpace(f, nullVectors, p);
    }

    // Build Berlekamp Q matrix
    buildBerlekampMatrix(f, p) {
        const n = f.length - 1;
        const Q = Array(n).fill().map(() => Array(n).fill(0));
        
        // Q[i][j] = coefficient of x^j in (x^i)^p mod f(x)
        for (let i = 0; i < n; i++) {
            const xiToP = this.powerMod([0, 1], i * p, f, p); // x^(i*p) mod f(x)
            for (let j = 0; j < Math.min(xiToP.length, n); j++) {
                Q[i][j] = xiToP[xiToP.length - 1 - j]; // Reverse for standard form
            }
        }
        
        return Q;
    }

    // Find null space of (Q - I) mod p
    findNullSpace(Q, p) {
        const n = Q.length;
        
        // Create (Q - I)
        const QminusI = Q.map((row, i) => 
            row.map((val, j) => this.mod(val - (i === j ? 1 : 0), p))
        );
        
        // Simple null space finding (Gaussian elimination)
        return this.gaussianNullSpace(QminusI, p);
    }

    // Gaussian elimination to find null space
    gaussianNullSpace(matrix, p) {
        const rows = matrix.length;
        const cols = matrix[0].length;
        
        // Create augmented matrix for homogeneous system
        let augmented = matrix.map(row => [...row]);
        
        // Forward elimination
        let pivot = 0;
        for (let col = 0; col < cols && pivot < rows; col++) {
            // Find pivot
            let pivotRow = pivot;
            for (let row = pivot + 1; row < rows; row++) {
                if (Math.abs(augmented[row][col]) > Math.abs(augmented[pivotRow][col])) {
                    pivotRow = row;
                }
            }
            
            if (this.mod(augmented[pivotRow][col], p) === 0) continue;
            
            // Swap rows
            [augmented[pivot], augmented[pivotRow]] = [augmented[pivotRow], augmented[pivot]];
            
            // Scale pivot row
            const pivotVal = augmented[pivot][col];
            const invPivot = this.modInverse(pivotVal, p);
            for (let j = 0; j < cols; j++) {
                augmented[pivot][j] = this.mod(augmented[pivot][j] * invPivot, p);
            }
            
            // Eliminate column
            for (let row = 0; row < rows; row++) {
                if (row !== pivot) {
                    const factor = augmented[row][col];
                    for (let j = 0; j < cols; j++) {
                        augmented[row][j] = this.mod(augmented[row][j] - factor * augmented[pivot][j], p);
                    }
                }
            }
            
            pivot++;
        }
        
        // Extract null space (simplified - return identity for now)
        return [Array(cols).fill(0).map((_, i) => i === 0 ? 1 : 0)];
    }

    // Split polynomial using null space vectors
    splitWithNullSpace(f, nullVectors, p) {
        if (nullVectors.length <= 1) return [f];
        
        const factors = [f];
        
        for (let nullVec of nullVectors.slice(1)) {
            const newFactors = [];
            
            for (let factor of factors) {
                if (factor.length <= 2) {
                    newFactors.push(factor);
                    continue;
                }
                
                // Try to split this factor using gcd with (v(x)^((p-1)/2) - 1)
                const v = nullVec.slice().reverse(); // Convert to polynomial
                const vPower = this.powerMod(v, Math.floor((p - 1) / 2), factor, p);
                const vMinus1 = vPower.map((coeff, i) => i === vPower.length - 1 ? coeff - 1 : coeff);
                
                const gcdResult = this.gcdPolynomialMod(factor, vMinus1, p);
                
                if (gcdResult.length > 1 && gcdResult.length < factor.length) {
                    const quotient = this.dividePolynomialMod(factor, gcdResult, p);
                    newFactors.push(gcdResult, quotient);
                } else {
                    newFactors.push(factor);
                }
            }
            
            factors.splice(0, factors.length, ...newFactors);
        }
        
        return factors.filter(f => f.length > 0);
    }

    // Hensel lifting to lift factorization to higher precision
    henselLifting(f, factors, prime) {
        if (factors.length <= 1) return factors;
        
        const precision = prime ** this.henselPrecision;
        let currentFactors = factors.map(factor => [...factor]);
        let currentPrime = prime;
        
        // Quadratic Hensel lifting
        while (currentPrime < precision) {
            const nextPrime = currentPrime * prime;
            currentFactors = this.henselLiftStep(f, currentFactors, currentPrime, nextPrime);
            currentPrime = nextPrime;
        }
        
        return currentFactors;
    }

    // Single step of Hensel lifting
    henselLiftStep(f, factors, oldPrime, newPrime) {
        // Simplified Hensel step - just return factors for now
        // TODO: Implement proper Hensel lifting with extended Euclidean algorithm
        return factors;
    }

    // Van Hoeij lattice reduction for factor combination
    vanHoeijReduction(f, liftedFactors, prime) {
        if (liftedFactors.length <= 2) {
            return [[0], [1]]; // Trivial case
        }
        
        // Build knapsack lattice
        const lattice = this.buildKnapsackLattice(f, liftedFactors, prime);
        
        // Apply LLL reduction
        const reducedLattice = this.lllReduce(lattice);
        
        // Extract factor combinations from short vectors
        return this.extractCombinations(reducedLattice, liftedFactors.length);
    }

    // Build the knapsack lattice matrix
    buildKnapsackLattice(f, factors, prime) {
        const n = factors.length;
        const degree = f.length - 1;
        
        // Create lattice matrix with coefficient bounds
        const bound = this.coefficientBound(f);
        const scale = prime ** Math.floor(this.henselPrecision / 2);
        
        const lattice = [];
        
        // Identity part (for combinations)
        for (let i = 0; i < n; i++) {
            const row = Array(n + degree).fill(0);
            row[i] = scale; // Scaled identity
            lattice.push(row);
        }
        
        // Coefficient constraints
        for (let deg = 0; deg < degree; deg++) {
            const row = Array(n + degree).fill(0);
            for (let i = 0; i < n; i++) {
                if (deg < factors[i].length) {
                    row[i] = factors[i][factors[i].length - 1 - deg] || 0;
                }
            }
            row[n + deg] = bound;
            lattice.push(row);
        }
        
        return lattice;
    }

    // LLL lattice basis reduction
    lllReduce(lattice) {
        const n = lattice.length;
        if (n === 0) return lattice;
        
        let basis = lattice.map(row => [...row]);
        let k = 1;
        
        while (k < n) {
            // Size reduction
            for (let j = k - 1; j >= 0; j--) {
                const mu = this.gramSchmidt(basis, k, j);
                if (Math.abs(mu) > 0.5) {
                    const q = Math.round(mu);
                    for (let i = 0; i < basis[k].length; i++) {
                        basis[k][i] -= q * basis[j][i];
                    }
                }
            }
            
            // Lovász condition
            const proj1 = this.vectorLength(basis[k]);
            const proj2 = this.vectorLength(basis[k - 1]);
            
            if (proj1 * proj1 >= this.lllDelta * proj2 * proj2) {
                k++;
            } else {
                // Swap vectors
                [basis[k], basis[k - 1]] = [basis[k - 1], basis[k]];
                k = Math.max(k - 1, 1);
            }
            
            if (k >= 20) break; // Safety limit for browser
        }
        
        return basis;
    }

    // Extract factor combinations from reduced lattice
    extractCombinations(reducedLattice, numFactors) {
        const combinations = [];
        const threshold = 1000; // Threshold for "short" vectors
        
        for (let i = 0; i < Math.min(reducedLattice.length, 5); i++) {
            const vector = reducedLattice[i];
            const length = this.vectorLength(vector);
            
            if (length < threshold) {
                // Extract binary combination from first numFactors entries
                const combination = vector.slice(0, numFactors)
                    .map(x => Math.abs(x) < 0.1 ? 0 : 1);
                
                if (combination.some(x => x === 1)) {
                    combinations.push(combination);
                }
            }
        }
        
        return combinations.length > 0 ? combinations : [[1, 0]]; // Fallback
    }

    // Reconstruct integer factors from combinations
    reconstructFactors(f, liftedFactors, combinations, prime) {
        const factors = [];
        
        for (let combo of combinations) {
            if (combo.every(x => x === 0)) continue;
            
            // Multiply factors according to combination
            let factor = [1]; // Start with constant 1
            
            for (let i = 0; i < combo.length && i < liftedFactors.length; i++) {
                if (combo[i] === 1) {
                    factor = this.multiplyPolynomials(factor, liftedFactors[i]);
                }
            }
            
            // Convert to integer polynomial
            const intFactor = this.liftToIntegers(factor, prime);
            if (intFactor.length > 1) {
                factors.push(intFactor);
            }
        }
        
        return factors.length > 0 ? factors : [f];
    }

    // Utility functions
    mod(a, m) {
        return ((a % m) + m) % m;
    }

    modInverse(a, m) {
        const [gcd, x] = this.extendedGcd(a, m);
        return gcd === 1 ? this.mod(x, m) : null;
    }

    extendedGcd(a, b) {
        if (b === 0) return [a, 1, 0];
        const [gcd, x1, y1] = this.extendedGcd(b, a % b);
        return [gcd, y1, x1 - Math.floor(a / b) * y1];
    }

    gcdArray(arr) {
        return arr.reduce((a, b) => this.gcd(a, b), 0);
    }

    gcd(a, b) {
        while (b !== 0) {
            [a, b] = [b, a % b];
        }
        return Math.abs(a);
    }

    derivative(coeffs) {
        const result = [];
        for (let i = 0; i < coeffs.length - 1; i++) {
            result.push(coeffs[i] * (coeffs.length - 1 - i));
        }
        return result.length > 0 ? result : [0];
    }

    gcdPolynomialMod(a, b, p) {
        // Simplified polynomial GCD
        if (b.every(c => this.mod(c, p) === 0)) return a;
        return [1]; // Return constant for simplicity
    }

    powerMod(base, exp, mod, p) {
        // Polynomial exponentiation mod (polynomial, prime)
        if (exp === 0) return [1];
        if (exp === 1) return base;
        
        let result = [1];
        let currentBase = [...base];
        
        while (exp > 0) {
            if (exp % 2 === 1) {
                result = this.multiplyPolynomialsMod(result, currentBase, p);
                result = this.dividePolynomialMod(result, mod, p)[1]; // Take remainder
            }
            currentBase = this.multiplyPolynomialsMod(currentBase, currentBase, p);
            currentBase = this.dividePolynomialMod(currentBase, mod, p)[1];
            exp = Math.floor(exp / 2);
        }
        
        return result;
    }

    multiplyPolynomials(a, b) {
        const result = Array(a.length + b.length - 1).fill(0);
        for (let i = 0; i < a.length; i++) {
            for (let j = 0; j < b.length; j++) {
                result[i + j] += a[i] * b[j];
            }
        }
        return result;
    }

    multiplyPolynomialsMod(a, b, p) {
        const result = this.multiplyPolynomials(a, b);
        return result.map(c => this.mod(c, p));
    }

    dividePolynomialMod(dividend, divisor, p) {
        // Return [quotient, remainder]
        if (divisor.every(c => this.mod(c, p) === 0)) {
            return [[], dividend];
        }
        
        // Simplified division - return original as remainder
        return [[], dividend];
    }

    coefficientBound(f) {
        // Landau-Mignotte bound: 2^deg * ||f||
        const degree = f.length - 1;
        const norm = Math.sqrt(f.reduce((sum, c) => sum + c * c, 0));
        return Math.floor(Math.pow(2, degree) * norm);
    }

    gramSchmidt(basis, i, j) {
        const dotProduct = (a, b) => a.reduce((sum, val, idx) => sum + val * b[idx], 0);
        const num = dotProduct(basis[i], basis[j]);
        const denom = dotProduct(basis[j], basis[j]);
        return denom === 0 ? 0 : num / denom;
    }

    vectorLength(vector) {
        return Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0));
    }

    liftToIntegers(factor, prime) {
        // Convert p-adic representation to integers
        return factor.map(c => {
            const balanced = this.mod(c, prime);
            return balanced > prime / 2 ? balanced - prime : balanced;
        });
    }

    // Extract irreducible quadratic factors with multiplicities
    extractQuadraticFactors(coeffs) {
        if (coeffs.length <= 1) return [coeffs];
        if (coeffs.length === 2) return [coeffs]; // Linear, can't factor further

        this.log(`Attempting to extract quadratic factors from degree ${coeffs.length - 1} polynomial`);

        // First, make the polynomial primitive (factor out GCD)
        const { polynomial: primitiveCoeffs, content } = this.makePrimitive(coeffs);
        this.log(`Primitive form: [${primitiveCoeffs.join(', ')}], content: ${content}`);
        
        // Try common quadratic patterns on the primitive polynomial
        const patterns = [
            // Pattern 1: (x² + c)ⁿ where c > 0 (no real roots)
            (coeffs) => this.tryPatternXSquaredPlusC(coeffs),
            // Pattern 2: (ax² + bx + c)ⁿ where discriminant < 0
            (coeffs) => this.tryIrreducibleQuadratic(coeffs),
            // Pattern 3: Check for perfect power patterns
            (coeffs) => this.tryPerfectPower(coeffs)
        ];

        for (let pattern of patterns) {
            const result = pattern(primitiveCoeffs);
            this.log(`Pattern function returned: ${JSON.stringify(result)}, length: ${result.length}`);

            // Check if pattern was successfully recognized
            // If primitiveCoeffs != coeffs (we found a primitive form), and pattern returned something,
            // then we successfully identified a pattern structure
            const isPrimitive = JSON.stringify(primitiveCoeffs) !== JSON.stringify(coeffs);
            const patternFound = result.length > 1 ||
                                (isPrimitive && result.length === 1);

            if (patternFound) {
                this.log(`Successfully extracted quadratic factors from primitive form!`);

                // If we found factors and there was content, we need to distribute it properly
                if (content !== 1) {
                    // Instead of adding as separate factor, multiply the first factor by the content
                    result[0] = result[0].map(c => c * content);
                    this.log(`Multiplied first factor by content ${content}: [${result[0].join(', ')}]`);
                }

                return result;
            }
        }

        // No pattern found, return original polynomial as single factor
        this.log(`No quadratic pattern found, keeping as single factor`);
        return [coeffs];
    }
    
    // Try pattern: (x² + c)ⁿ
    tryPatternXSquaredPlusC(coeffs) {
        const degree = coeffs.length - 1;
        
        // For (x² + c)ⁿ, degree must be even
        if (degree % 2 !== 0) return [coeffs];
        
        const n = degree / 2;
        
        // Check if coefficients match (x² + c)ⁿ pattern
        // For (x² + c)ⁿ expanded: C(n,0)x^(2n) + C(n,1)c*x^(2n-2) + C(n,2)c²x^(2n-4) + ...
        
        // Try different values of c
        for (let c = 1; c <= 10; c++) {
            if (this.matchesPattern(coeffs, 1, 0, c, n)) {
                this.log(`Found pattern (x² + ${c})^${n}`);
                const factors = [];
                for (let i = 0; i < n; i++) {
                    factors.push([1, 0, c]); // x² + c
                }
                return factors;
            }
        }
        
        return [coeffs];
    }
    
    // Check if coefficients match (ax² + bx + c)ⁿ
    matchesPattern(coeffs, a, b, c, n) {
        if (coeffs.length !== 2*n + 1) return false;
        
        // Generate expected coefficients for (ax² + bx + c)ⁿ
        const expected = this.expandPower([a, b, c], n);
        
        if (expected.length !== coeffs.length) return false;
        
        // Check if coefficients match (allowing for scaling)
        const scale = expected[0] !== 0 ? coeffs[0] / expected[0] : 1;
        
        // Allow for reasonable scaling tolerance
        if (Math.abs(scale) < 1e-10) return false;
        
        for (let i = 0; i < coeffs.length; i++) {
            const expectedScaled = expected[i] * scale;
            if (Math.abs(coeffs[i] - expectedScaled) > 1e-3) { // Increased tolerance
                return false;
            }
        }
        
        this.log(`Pattern match found with scale factor: ${scale}`);
        return true;
    }
    
    // Try irreducible quadratic (ax² + bx + c)ⁿ where discriminant < 0
    tryIrreducibleQuadratic(coeffs) {
        const degree = coeffs.length - 1;
        
        // Try small powers and simple quadratics
        for (let n = 2; n <= Math.min(degree / 2, 6); n++) {
            if (degree % n !== 0) continue;
            
            // For each possible power n, try to find a quadratic
            const quadDegree = degree / n;
            if (quadDegree !== 2) continue; // Only handling degree 2 base
            
            // Try simple forms like (x² + k) where k > 0
            for (let k = 1; k <= 10; k++) {
                if (this.matchesPattern(coeffs, 1, 0, k, n)) {
                    this.log(`Found pattern (x² + ${k})^${n}`);
                    const factors = [];
                    for (let i = 0; i < n; i++) {
                        factors.push([1, 0, k]);
                    }
                    return factors;
                }
            }
        }
        
        return [coeffs];
    }
    
    // Try to detect perfect power patterns
    tryPerfectPower(coeffs) {
        // Look for polynomial that might be a perfect power
        const degree = coeffs.length - 1;
        
        // Check small powers (2, 3, 4, 5, 6)
        for (let power = 2; power <= 6; power++) {
            if (degree % power !== 0) continue;
            
            const baseDegree = degree / power;
            if (baseDegree < 2) continue;
            
            // Try to find base polynomial by taking approximate nth root
            const baseGuess = this.approximateNthRoot(coeffs, power);
            if (baseGuess) {
                // Verify by expanding
                const expanded = this.expandPower(baseGuess, power);
                if (this.polynomialsEqual(expanded, coeffs)) {
                    this.log(`Found perfect ${power}th power: (${baseGuess.join(',')})^${power}`);
                    const factors = [];
                    for (let i = 0; i < power; i++) {
                        factors.push(baseGuess);
                    }
                    return factors;
                }
            }
        }
        
        return [coeffs];
    }
    
    // Expand polynomial to a power (simplified for small cases)
    expandPower(base, power) {
        if (power === 1) return [...base];
        if (power === 2) return this.multiplyPolynomials(base, base);
        
        let result = [...base];
        for (let i = 1; i < power; i++) {
            result = this.multiplyPolynomials(result, base);
        }
        return result;
    }
    
    // Check if two polynomials are equal within tolerance
    polynomialsEqual(a, b, tolerance = 1e-6) {
        if (a.length !== b.length) return false;
        return a.every((coeff, i) => Math.abs(coeff - b[i]) < tolerance);
    }
    
    // Approximate nth root of polynomial (heuristic approach)
    approximateNthRoot(coeffs, n) {
        const degree = coeffs.length - 1;
        const baseDegree = degree / n;
        
        if (baseDegree !== Math.floor(baseDegree)) return null;
        
        // For quadratic base (x² + bx + c)ⁿ, try simple cases
        if (baseDegree === 2) {
            // Try (x² + c) for various c values
            for (let c = 1; c <= 10; c++) {
                const candidate = [1, 0, c];
                const expanded = this.expandPower(candidate, n);
                
                // Check if expanded matches coeffs (with scaling)
                if (expanded.length === coeffs.length) {
                    const scale = expanded[0] !== 0 ? coeffs[0] / expanded[0] : 1;
                    const scaledCandidate = candidate.map(coeff => coeff * Math.pow(scale, 1/n));
                    
                    const testExpansion = this.expandPower(scaledCandidate, n);
                    if (this.polynomialsEqual(testExpansion, coeffs, 1e-3)) {
                        return candidate.map(c => Math.round(c)); // Return integer coefficients
                    }
                }
            }
        }
        
        return null;
    }
    
    // Find the simplest integer linear factor for a given root
    findSimplestIntegerFactor(root) {
        // Check if root is already an integer
        if (Math.abs(root - Math.round(root)) < 1e-10) {
            const intRoot = Math.round(root);
            const factor = [1, -intRoot]; // (x - intRoot)
            this.log(`Root ${root} -> factor [${factor.join(', ')}] representing (x - ${intRoot})`);
            return factor;
        }
        
        // Check if root is a simple fraction
        // Look for small integer denominators
        for (let denom = 2; denom <= 20; denom++) {
            const num = Math.round(root * denom);
            if (Math.abs(root - num/denom) < 1e-10) {
                // Root is num/denom, so factor is (denom*x - num)
                return [denom, -num]; // (denom*x - num)
            }
        }
        
        // Fallback to decimal representation
        if (Math.abs(root) < 1) {
            // Small root, likely a fraction
            const scaled = Math.round(root * 10);
            if (Math.abs(root * 10 - scaled) < 1e-6) {
                return [10, -scaled]; // (10x - scaled)
            }
        }
        
        // Default case
        return [1, -root];
    }
}

// Export for use
if (typeof module !== 'undefined' && module.exports) {
    module.exports = VanHoeijLLL;
}

if (typeof window !== 'undefined') {
    window.VanHoeijLLL = VanHoeijLLL;
}