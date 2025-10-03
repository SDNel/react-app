// Professional MathJax LaTeX Rendering Engine
// Converts mathematical expressions to publication-quality typography

class ProMathRenderer {
    constructor() {
        this.isReady = false;
        this.renderQueue = [];

        this.init();
    }

    async init() {
        // Wait for MathJax to be fully loaded
        await this.waitForMathJax();
        this.isReady = true;

        // Process any queued renders
        await this.processQueue();

        console.log('✅ ProMathRenderer ready');
    }

    async waitForMathJax() {
        return new Promise((resolve) => {
            if (window.MathJax && window.MathJax.typesetPromise) {
                resolve();
            } else {
                setTimeout(() => this.waitForMathJax().then(resolve), 100);
            }
        });
    }

    async processQueue() {
        while (this.renderQueue.length > 0) {
            const task = this.renderQueue.shift();
            await this.updateElement(task.elementId, task.latex);
        }
    }

    async updateElement(elementId, latex) {
        if (!this.isReady) {
            this.renderQueue.push({ elementId, latex });
            return;
        }

        try {
            const element = document.getElementById(elementId);
            if (!element) {
                console.warn(`Element ${elementId} not found for LaTeX rendering`);
                return;
            }

            // Set the LaTeX content
            element.innerHTML = `$$${latex}$$`;

            // Render with MathJax
            await window.MathJax.typesetPromise([element]);

        } catch (error) {
            console.error('LaTeX rendering error:', error);
            // Fallback display
            const element = document.getElementById(elementId);
            if (element) {
                element.innerHTML = `<span class="math-error">Render Error: ${latex}</span>`;
            }
        }
    }

    renderStandardForm(coefficients) {
        const terms = [];
        const degree = coefficients.length - 1;

        for (let i = 0; i < coefficients.length; i++) {
            const coeff = coefficients[i];
            const power = degree - i;

            if (Math.abs(coeff) < 1e-10) continue; // Skip zero coefficients

            let term = '';
            const sign = coeff >= 0 ? (terms.length > 0 ? '+' : '') : '-';
            const absCoeff = Math.abs(coeff);

            if (power === 0) {
                term = absCoeff.toString();
            } else if (power === 1) {
                if (absCoeff === 1) {
                    term = 'x';
                } else {
                    term = `${absCoeff}x`;
                }
            } else {
                if (absCoeff === 1) {
                    term = `x^{${power}}`;
                } else {
                    term = `${absCoeff}x^{${power}}`;
                }
            }

            terms.push(sign + term);
        }

        if (terms.length === 0) {
            return 'f(x) = 0';
        }

        return `f(x) = ${terms.join('').replace(/^\+/, '')}`;
    }

    renderFactoredForm(factorization) {
        if (!factorization || !factorization.success) {
            return 'f(x) = \\text{Factorization not available}';
        }

        const factors = factorization.factors;
        if (!factors || factors.length === 0) {
            return 'f(x) = \\text{No factors found}';
        }

        let latex = 'f(x) = ';

        // Leading coefficient
        const leadingCoeff = factorization.leadingCoeff || 1;
        if (leadingCoeff !== 1) {
            latex += leadingCoeff.toString();
        }

        // Render each factor
        for (let factor of factors) {
            if (factor.length === 1) {
                // Constant factor
                const constant = factor[0];
                if (constant !== 1) {
                    latex += `(${constant})`;
                }
            } else if (factor.length === 2) {
                // Linear factor: ax + b
                const [a, b] = factor;
                if (a === 1) {
                    if (b >= 0) {
                        latex += `(x + ${b})`;
                    } else {
                        latex += `(x - ${Math.abs(b)})`;
                    }
                } else {
                    latex += `(${this.renderPolynomial(factor)})`;
                }
            } else {
                // Higher degree factor
                latex += `(${this.renderPolynomial(factor)})`;
            }
        }

        return latex;
    }

    renderPolynomial(coefficients) {
        const terms = [];
        const degree = coefficients.length - 1;

        for (let i = 0; i < coefficients.length; i++) {
            const coeff = coefficients[i];
            const power = degree - i;

            if (Math.abs(coeff) < 1e-10) continue;

            let term = '';
            const sign = coeff >= 0 ? (terms.length > 0 ? '+' : '') : '-';
            const absCoeff = Math.abs(coeff);

            if (power === 0) {
                term = absCoeff.toString();
            } else if (power === 1) {
                if (absCoeff === 1) {
                    term = 'x';
                } else {
                    term = `${absCoeff}x`;
                }
            } else {
                if (absCoeff === 1) {
                    term = `x^{${power}}`;
                } else {
                    term = `${absCoeff}x^{${power}}`;
                }
            }

            terms.push(sign + term);
        }

        if (terms.length === 0) return '0';
        return terms.join('').replace(/^\+/, '');
    }

    renderFactorDetails(factorization) {
        if (!factorization || !factorization.factors) {
            return '<div class="pro-factor-detail">No factorization details available</div>';
        }

        let html = '<div class="pro-factor-details-list">';

        factorization.factors.forEach((factor, index) => {
            html += '<div class="pro-factor-detail">';

            if (factor.length === 1) {
                html += `<span class="pro-factor-type">Constant:</span> ${factor[0]}`;
            } else if (factor.length === 2) {
                const [a, b] = factor;
                const root = -b / a;
                html += `<span class="pro-factor-type">Linear:</span> `;
                html += `Root at x = ${root.toFixed(3)}`;
            } else {
                html += `<span class="pro-factor-type">Degree ${factor.length - 1}:</span> `;
                html += `${this.renderPolynomial(factor)}`;
            }

            html += '</div>';
        });

        html += '</div>';
        return html;
    }

    renderCriticalPoints(criticalPoints) {
        if (!criticalPoints || criticalPoints.length === 0) {
            return '<div class="pro-critical-point">No critical points found</div>';
        }

        let html = '<div class="pro-critical-points-list">';

        criticalPoints.forEach((point, index) => {
            html += '<div class="pro-critical-point">';
            html += `<span class="pro-critical-x">x = ${point.x.toFixed(4)}</span>`;
            html += `<span class="pro-critical-y">f(x) = ${point.y.toFixed(4)}</span>`;
            html += `<span class="pro-critical-type">${point.type}</span>`;
            html += '</div>';
        });

        html += '</div>';
        return html;
    }

    renderDerivative(coefficients, order = 1) {
        const orderNames = ['', 'f\'(x)', 'f\'\'(x)', 'f\'\'\'(x)'];
        const orderName = orderNames[order] || `f^{(${order})}(x)`;

        const polynomial = this.renderPolynomial(coefficients);
        return `${orderName} = ${polynomial}`;
    }

    renderIntegral(coefficients, definite = false, bounds = null) {
        // Calculate antiderivative
        const antiderivative = [];
        const degree = coefficients.length - 1;

        for (let i = 0; i < coefficients.length; i++) {
            const coeff = coefficients[i];
            const power = degree - i;
            const newPower = power + 1;
            const newCoeff = coeff / newPower;
            antiderivative.push(newCoeff);
        }

        antiderivative.push(0); // Add constant term placeholder

        const polynomialStr = this.renderPolynomial(antiderivative);

        if (definite && bounds) {
            return `\\int_{${bounds.lower}}^{${bounds.upper}} f(x) \\, dx = ${polynomialStr}`;
        } else {
            return `\\int f(x) \\, dx = ${polynomialStr} + C`;
        }
    }

    renderComplexRoot(real, imag) {
        if (Math.abs(imag) < 1e-10) {
            return real.toFixed(4);
        }

        const realPart = Math.abs(real) < 1e-10 ? '' : real.toFixed(4);
        const imagPart = Math.abs(imag - 1) < 1e-10 ? 'i' :
                        Math.abs(imag + 1) < 1e-10 ? '-i' :
                        `${imag.toFixed(4)}i`;

        if (realPart === '') return imagPart;

        const sign = imag >= 0 ? '+' : '';
        return `${realPart} ${sign} ${imagPart}`;
    }

    renderMatrix(matrix) {
        let latex = '\\begin{pmatrix}';

        for (let row of matrix) {
            latex += row.map(x => x.toString()).join(' & ');
            latex += '\\\\';
        }

        latex += '\\end{pmatrix}';
        return latex;
    }

    // Utility method for formatting numbers
    formatNumber(num, precision = 4) {
        if (Math.abs(num) < 1e-10) return '0';
        if (Number.isInteger(num) && Math.abs(num) < 1000) return num.toString();
        return num.toFixed(precision).replace(/\.?0+$/, '');
    }
}