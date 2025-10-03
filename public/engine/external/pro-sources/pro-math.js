// Professional Graph Manager for Polynomial Explorer Pro
// Enhanced visualization with professional mathematical features

class ProGraphManager {
    constructor(containerId) {
        this.containerId = containerId;
        this.polynomial = null;
        this.currentView = { x: [-10, 10], y: [-10, 10] };
        this.features = {
            showDerivatives: false,
            showCriticalPoints: true,
            showRoots: true,
            showGrid: true,
            showAsymptotes: false
        };

        this.init();
    }

    init() {
        // Initialize empty graph
        this.setupEmptyGraph();
        console.log('📊 ProGraphManager initialized');
    }

    setupEmptyGraph() {
        const layout = {
            title: {
                text: 'Polynomial Visualization',
                font: { size: 16 }
            },
            xaxis: {
                title: 'x',
                zeroline: true,
                zerolinewidth: 2,
                zerolinecolor: 'gray',
                gridcolor: 'lightgray',
                range: this.currentView.x
            },
            yaxis: {
                title: 'f(x)',
                zeroline: true,
                zerolinewidth: 2,
                zerolinecolor: 'gray',
                gridcolor: 'lightgray',
                range: this.currentView.y
            },
            showlegend: false,
            hovermode: 'x unified',
            dragmode: 'pan',
            margin: { l: 50, r: 30, t: 50, b: 50 }
        };

        const config = {
            responsive: true,
            displayModeBar: true,
            modeBarButtonsToRemove: ['lasso2d', 'select2d'],
            displaylogo: false,
            scrollZoom: true
        };

        // Create initial trace with a simple polynomial (y = 1) like the original
        const initialTrace = [{
            x: [-10, -5, 0, 5, 10],
            y: [1, 1, 1, 1, 1],
            mode: 'lines',
            type: 'scatter',
            line: {
                color: '#2ecc71',
                width: 3,
                shape: 'spline',
                smoothing: 0.8
            },
            name: 'p(x)',
            hovertemplate: 'x: %{x:.3f}<br>y: %{y:.3f}<extra></extra>'
        }];

        Plotly.newPlot(this.containerId, initialTrace, layout, config);

        // Set up view change listener
        this.setupViewListeners();
    }

    setupViewListeners() {
        const plotDiv = document.getElementById(this.containerId);

        plotDiv.on('plotly_relayout', (eventData) => {
            let needsRedraw = false;
            let newXRange = null;
            let newYRange = null;

            if (eventData['xaxis.range[0]'] !== undefined) {
                newXRange = [eventData['xaxis.range[0]'], eventData['xaxis.range[1]']];
                needsRedraw = true;
            }

            if (eventData['yaxis.range[0]'] !== undefined) {
                newYRange = [eventData['yaxis.range[0]'], eventData['yaxis.range[1]']];
            }

            if (needsRedraw && this.polynomial) {
                this.currentView.x = newXRange || this.currentView.x;
                this.currentView.y = newYRange || this.currentView.y;
                this.redrawPolynomial();
            }
        });
    }

    updatePolynomial(polynomial) {
        this.polynomial = polynomial;
        this.redrawPolynomial();
        this.smartScale();
    }

    redrawPolynomial() {
        if (!this.polynomial) return;

        const traces = [];

        // Main polynomial curve
        const mainCurve = this.generatePolynomialTrace();
        traces.push(mainCurve);

        // Add derivative traces if enabled
        if (this.features.showDerivatives) {
            const derivTraces = this.generateDerivativeTraces();
            traces.push(...derivTraces);
        }

        // Add feature annotations
        const annotations = this.generateFeatureTraces();
        traces.push(...annotations);

        // Update the plot using the same method as original
        if (traces.length > 0) {
            const mainTrace = traces[0];
            const update = {
                x: [mainTrace.x],
                y: [mainTrace.y]
            };
            Plotly.restyle(this.containerId, update, [0]);
        }

        // Update stats display
        this.updateGraphStats();
    }

    generatePolynomialTrace() {
        const xRange = this.currentView.x;
        const points = this.generateFunctionPoints(
            this.polynomial.coefficients,
            xRange[0],
            xRange[1],
            1000
        );

        return {
            x: points.x,
            y: points.y,
            mode: 'lines',
            type: 'scatter',
            line: {
                color: '#2ecc71',
                width: 3,
                shape: 'spline',
                smoothing: 0.8
            },
            name: 'p(x)',
            hovertemplate: 'x: %{x:.3f}<br>y: %{y:.3f}<extra></extra>'
        };
    }

    generateDerivativeTraces() {
        const traces = [];

        // First derivative
        if (this.polynomial.degree > 0) {
            const firstDeriv = this.calculateDerivative(this.polynomial.coefficients);
            const points = this.generateFunctionPoints(
                firstDeriv,
                this.currentView.x[0],
                this.currentView.x[1],
                500
            );

            traces.push({
                x: points.x,
                y: points.y,
                mode: 'lines',
                type: 'scatter',
                line: { color: '#e74c3c', width: 2, dash: 'dash' },
                name: "f'(x)",
                hovertemplate: 'x: %{x:.3f}<br>f\'(x): %{y:.3f}<extra></extra>'
            });
        }

        // Second derivative
        if (this.polynomial.degree > 1) {
            const firstDeriv = this.calculateDerivative(this.polynomial.coefficients);
            const secondDeriv = this.calculateDerivative(firstDeriv);
            const points = this.generateFunctionPoints(
                secondDeriv,
                this.currentView.x[0],
                this.currentView.x[1],
                500
            );

            traces.push({
                x: points.x,
                y: points.y,
                mode: 'lines',
                type: 'scatter',
                line: { color: '#f39c12', width: 2, dash: 'dot' },
                name: "f''(x)",
                hovertemplate: 'x: %{x:.3f}<br>f\'\'(x): %{y:.3f}<extra></extra>'
            });
        }

        return traces;
    }

    generateFeatureTraces() {
        const traces = [];

        if (!this.features.showRoots && !this.features.showCriticalPoints) {
            return traces;
        }

        // Find and display roots
        if (this.features.showRoots) {
            const roots = this.findRootsInRange();
            if (roots.length > 0) {
                traces.push({
                    x: roots.map(r => r.x),
                    y: roots.map(r => 0),
                    mode: 'markers',
                    type: 'scatter',
                    marker: {
                        color: '#27ae60',
                        size: 10,
                        symbol: 'circle',
                        line: { color: '#1e8449', width: 2 }
                    },
                    name: 'Roots',
                    hovertemplate: 'Root: x = %{x:.4f}<extra></extra>'
                });
            }
        }

        // Find and display critical points
        if (this.features.showCriticalPoints && this.polynomial.degree > 0) {
            const criticalPoints = this.findCriticalPointsInRange();
            if (criticalPoints.length > 0) {
                traces.push({
                    x: criticalPoints.map(p => p.x),
                    y: criticalPoints.map(p => p.y),
                    mode: 'markers',
                    type: 'scatter',
                    marker: {
                        color: '#8e44ad',
                        size: 8,
                        symbol: 'diamond',
                        line: { color: '#6c3483', width: 2 }
                    },
                    name: 'Critical Points',
                    hovertemplate: 'Critical: (%{x:.4f}, %{y:.4f})<extra></extra>'
                });
            }
        }

        return traces;
    }

    generateFunctionPoints(coefficients, xMin, xMax, numPoints) {
        const points = { x: [], y: [] };
        const dx = (xMax - xMin) / numPoints;

        for (let i = 0; i <= numPoints; i++) {
            const x = xMin + i * dx;
            const y = this.evaluatePolynomial(coefficients, x);

            if (isFinite(y) && Math.abs(y) < 1e6) {
                points.x.push(x);
                points.y.push(y);
            }
        }

        return points;
    }

    evaluatePolynomial(coefficients, x) {
        let result = 0;
        const degree = coefficients.length - 1;

        for (let i = 0; i < coefficients.length; i++) {
            result += coefficients[i] * Math.pow(x, degree - i);
        }

        return result;
    }

    calculateDerivative(coefficients) {
        const degree = coefficients.length - 1;
        if (degree === 0) return [0];

        const derivative = [];
        for (let i = 0; i < degree; i++) {
            derivative.push(coefficients[i] * (degree - i));
        }

        return derivative;
    }

    findRootsInRange() {
        // Simplified root finding using numerical methods
        const roots = [];
        const xMin = this.currentView.x[0];
        const xMax = this.currentView.x[1];
        const step = (xMax - xMin) / 1000;

        let prevY = this.evaluatePolynomial(this.polynomial.coefficients, xMin);

        for (let x = xMin + step; x <= xMax; x += step) {
            const y = this.evaluatePolynomial(this.polynomial.coefficients, x);

            // Sign change indicates a root
            if (prevY * y < 0) {
                // Refine using bisection
                const root = this.bisectionMethod(
                    this.polynomial.coefficients,
                    x - step,
                    x,
                    1e-8
                );
                if (root !== null) {
                    roots.push({ x: root });
                }
            }

            prevY = y;
        }

        return roots;
    }

    findCriticalPointsInRange() {
        if (this.polynomial.degree <= 0) return [];

        const derivative = this.calculateDerivative(this.polynomial.coefficients);
        const criticalPoints = [];
        const xMin = this.currentView.x[0];
        const xMax = this.currentView.x[1];
        const step = (xMax - xMin) / 1000;

        let prevY = this.evaluatePolynomial(derivative, xMin);

        for (let x = xMin + step; x <= xMax; x += step) {
            const y = this.evaluatePolynomial(derivative, x);

            if (prevY * y < 0) {
                const criticalX = this.bisectionMethod(derivative, x - step, x, 1e-8);
                if (criticalX !== null) {
                    const criticalY = this.evaluatePolynomial(this.polynomial.coefficients, criticalX);
                    criticalPoints.push({ x: criticalX, y: criticalY });
                }
            }

            prevY = y;
        }

        return criticalPoints;
    }

    bisectionMethod(coefficients, a, b, tolerance = 1e-10) {
        let fa = this.evaluatePolynomial(coefficients, a);
        let fb = this.evaluatePolynomial(coefficients, b);

        if (fa * fb > 0) return null;

        for (let i = 0; i < 50; i++) {
            const c = (a + b) / 2;
            const fc = this.evaluatePolynomial(coefficients, c);

            if (Math.abs(fc) < tolerance) return c;

            if (fa * fc < 0) {
                b = c;
                fb = fc;
            } else {
                a = c;
                fa = fc;
            }

            if (Math.abs(b - a) < tolerance) return (a + b) / 2;
        }

        return (a + b) / 2;
    }

    smartScale() {
        if (!this.polynomial) return;

        // Find optimal viewing range based on polynomial properties
        const degree = this.polynomial.degree;
        const leadingCoeff = this.polynomial.coefficients[0];

        // Estimate reasonable x-range
        let xRange = [-10, 10];
        if (degree > 2) {
            const scale = Math.pow(Math.abs(leadingCoeff), -1/degree) * 5;
            xRange = [-scale, scale];
        }

        // Sample function to find reasonable y-range
        const samples = [];
        const numSamples = 100;
        const dx = (xRange[1] - xRange[0]) / numSamples;

        for (let i = 0; i <= numSamples; i++) {
            const x = xRange[0] + i * dx;
            const y = this.evaluatePolynomial(this.polynomial.coefficients, x);
            if (isFinite(y) && Math.abs(y) < 1e6) {
                samples.push(y);
            }
        }

        if (samples.length > 0) {
            const minY = Math.min(...samples);
            const maxY = Math.max(...samples);
            const rangeY = maxY - minY;
            const padding = rangeY * 0.1;

            const yRange = [minY - padding, maxY + padding];

            this.currentView = { x: xRange, y: yRange };

            Plotly.relayout(this.containerId, {
                'xaxis.range': xRange,
                'yaxis.range': yRange
            });
        }
    }

    resetView() {
        this.currentView = { x: [-10, 10], y: [-10, 10] };

        Plotly.relayout(this.containerId, {
            'xaxis.range': [-10, 10],
            'yaxis.range': [-10, 10]
        });
    }

    toggleFeature(featureName) {
        if (this.features.hasOwnProperty(featureName)) {
            this.features[featureName] = !this.features[featureName];
            this.redrawPolynomial();
        }
    }

    resetView() {
        console.log('🔄 Resetting view...');
        this.currentView = { x: [-10, 10], y: [-10, 10] };

        const update = {
            'xaxis.range': this.currentView.x,
            'yaxis.range': this.currentView.y
        };

        Plotly.relayout(this.containerId, update);
        this.redrawPolynomial();
    }

    updateGraphStats() {
        const statsElement = document.getElementById('pro-graph-stats');
        if (!statsElement || !this.polynomial) return;

        const xRange = this.currentView.x;
        const yRange = this.currentView.y;

        let stats = `View: x ∈ [${xRange[0].toFixed(1)}, ${xRange[1].toFixed(1)}], `;
        stats += `y ∈ [${yRange[0].toFixed(1)}, ${yRange[1].toFixed(1)}] • `;
        stats += `Degree ${this.polynomial.degree} polynomial`;

        statsElement.textContent = stats;
    }
}