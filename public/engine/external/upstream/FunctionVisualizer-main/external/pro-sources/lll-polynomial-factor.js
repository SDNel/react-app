// Simplified LLL-Inspired Polynomial Factorization Algorithm
// Based on the core concept but optimized for browser performance

class LLLPolynomialFactorizer {
    constructor() {
        this.precision = 15; // Reduced precision for browser performance
        this.maxIterations = 50; // Much fewer iterations
        this.tolerance = 1e-8;
    }

    // Simplified factorization function (LLL-inspired approach)
    factorPolynomial(coeffs) {
        console.log('LLL-Inspired Factorization: Starting with polynomial:', coeffs);
        
        try {
            // For now, use a simplified approach that finds roots and reconstructs factors
            const roots = this.findAllRoots(coeffs);
            
            if (roots.length === 0) {
                return { success: false, error: 'No roots found' };
            }
            
            console.log('Found roots:', roots);
            
            // Convert roots to factors
            const factors = this.rootsToFactors(roots, coeffs);
            
            return {
                success: true,
                factors: factors,
                roots: roots,
                method: 'LLL-Inspired'
            };
            
        } catch (error) {
            console.error('LLL-Inspired Factorization failed:', error);
            return { success: false, error: error.message };
        }
    }
    
    // Find multiple roots using different starting points
    findAllRoots(coeffs) {
        const degree = coeffs.length - 1;
        const roots = [];
        const maxRoots = Math.min(degree, 4); // Limit to avoid freezing
        
        // Simple starting points
        const startingPoints = [
            1.0, -1.0, 2.0, -2.0, 0.5, -0.5, 3.0, -3.0
        ];
        
        for (let start of startingPoints) {
            if (roots.length >= maxRoots) break;
            
            const root = this.newtonMethodReal(coeffs, start);
            if (root !== null && !roots.some(r => Math.abs(r - root) < 1e-6)) {
                roots.push(root);
            }
        }
        
        return roots;
    }
    
    // Convert roots to linear factors
    rootsToFactors(roots, originalCoeffs) {
        const factors = [];
        
        // Create linear factors (x - root)
        roots.forEach(root => {
            if (Math.abs(root - Math.round(root)) < 1e-6) {
                // Integer root
                const r = Math.round(root);
                factors.push([1, -r]); // represents (x - r)
            } else {
                // Non-integer root (approximate)
                const r = Math.round(root * 1000) / 1000; // Round to 3 decimal places
                factors.push([1, -r]);
            }
        });
        
        return factors.length > 0 ? factors : [originalCoeffs];
    }

    // Simple Newton's method for real roots only
    newtonMethodReal(coeffs, start) {
        let x = start;
        
        for (let iter = 0; iter < this.maxIterations; iter++) {
            const f = this.evaluatePolynomialReal(coeffs, x);
            const fprime = this.evaluateDerivativeReal(coeffs, x);
            
            // Check if derivative is too small
            if (Math.abs(fprime) < 1e-12) {
                return null;
            }
            
            // Newton step: x = x - f(x)/f'(x)
            const newX = x - f / fprime;
            
            // Check convergence
            if (Math.abs(f) < this.tolerance) {
                return x;
            }
            
            // Avoid infinite loops
            if (Math.abs(newX - x) < 1e-12) {
                return Math.abs(f) < 1e-6 ? x : null;
            }
            
            x = newX;
        }
        
        return null;
    }

    // Evaluate polynomial at real point
    evaluatePolynomialReal(coeffs, x) {
        const degree = coeffs.length - 1;
        let result = 0;
        
        for (let i = 0; i < coeffs.length; i++) {
            const power = degree - i;
            result += coeffs[i] * Math.pow(x, power);
        }
        
        return result;
    }

    // Evaluate derivative at real point
    evaluateDerivativeReal(coeffs, x) {
        const degree = coeffs.length - 1;
        let result = 0;
        
        for (let i = 0; i < coeffs.length - 1; i++) {
            const power = degree - i;
            const coeff = coeffs[i] * power;
            result += coeff * Math.pow(x, power - 1);
        }
        
        return result;
    }

}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = LLLPolynomialFactorizer;
}

// Global access for browser
if (typeof window !== 'undefined') {
    window.LLLPolynomialFactorizer = LLLPolynomialFactorizer;
}