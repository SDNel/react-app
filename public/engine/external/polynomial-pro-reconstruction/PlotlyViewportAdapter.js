/**
 * PlotlyViewportAdapter - Isolation layer between Plotly and our application
 *
 * Following ChatGPT's architectural recommendation, this adapter:
 * 1. Maps world ↔ screen coordinates using Plotly's axis ranges & margins
 * 2. Relays relayout events to maintain pixel scale and viewport offset
 * 3. Provides methods to position overlays at exact CSS pixel positions
 * 4. Isolates all Plotly-specific quirks from business logic
 *
 * This ensures we can swap Plotly for another renderer without touching core logic.
 */
class PlotlyViewportAdapter {
    constructor(containerId) {
        this.containerId = containerId;
        this.plotDiv = null;

        // Cached viewport parameters
        this.xRange = [-5, 5];
        this.yRange = [-5, 5];
        this.plotWidth = 0;
        this.plotHeight = 0;
        this.margins = { l: 50, r: 30, t: 50, b: 50 };

        // Pixel scale for CSS pixel contract
        this.pixelScale = 50; // pixels per unit
        this.viewportOffset = { x: 0, y: 0 };

        // Event listeners
        this.listeners = {
            relayout: new Set(),
            resize: new Set(),
            hover: new Set(),
            click: new Set()
        };

        // HiDPI support
        this.devicePixelRatio = window.devicePixelRatio || 1;

        // Debug mode for coordinate verification
        this.debugMode = false;
        this.roundTripTolerance = 0.5; // pixels
    }

    /**
     * Initialize Plotly plot with standard configuration
     */
    initialize(config = {}) {
        this.plotDiv = document.getElementById(this.containerId);
        if (!this.plotDiv) {
            throw new Error(`Container ${this.containerId} not found`);
        }

        const defaultLayout = {
            xaxis: {
                title: config.xTitle || 'Real',
                zeroline: true,
                zerolinewidth: 2,
                zerolinecolor: 'gray',
                gridcolor: 'lightgray',
                range: this.xRange,
                showgrid: true,
                showline: true,
                showticklabels: true
            },
            yaxis: {
                title: config.yTitle || 'Imaginary',
                zeroline: true,
                zerolinewidth: 2,
                zerolinecolor: 'gray',
                gridcolor: 'lightgray',
                range: this.yRange,
                scaleanchor: config.aspectRatio ? 'x' : undefined,
                showgrid: true,
                showline: true,
                showticklabels: true
            },
            dragmode: 'pan',
            hovermode: 'closest',
            // ensure no persisted selection shapes survive relayouts
            selections: [],
            showlegend: false,
            margin: this.margins,
            ...config.layout
        };

        const defaultConfig = {
            responsive: true,
            displayModeBar: true,
            // remove selection/box-zoom tools; controller owns all interaction
            modeBarButtonsToRemove: ['lasso2d', 'select2d', 'zoom2d', 'autoScale2d', 'resetScale2d'],
            displaylogo: false,
            scrollZoom: true,
            // avoid double-click autoscale (can leave transient overlays)
            doubleClick: false,
            // minor: prevents built-in tips from stealing focus
            showTips: false,
            ...config.plotlyConfig
        };

        // Create plot with initial empty trace to ensure axes are shown
        const initialTrace = {
            x: [0],
            y: [0],
            mode: 'markers',
            marker: {
                size: 1,
                color: 'transparent'
            },
            showlegend: false
        };

        Plotly.newPlot(this.containerId, [initialTrace], defaultLayout, defaultConfig);

        // Set up event listeners
        this._setupPlotlyListeners();

        // belt & suspenders: enforce pan + empty selections after first render
        Plotly.relayout(this.containerId, { dragmode: 'pan', selections: [] });

        // Initial viewport sync
        this._syncViewport();

        return this;
    }

    /**
     * World to screen coordinate conversion
     * Accounts for Plotly margins and axis ranges
     */
    worldToScreen(worldX, worldY) {
        const rect = this.plotDiv.getBoundingClientRect();

        // Calculate position within plot area (excluding margins)
        const plotX = ((worldX - this.xRange[0]) / (this.xRange[1] - this.xRange[0])) * this.plotWidth;
        const plotY = ((this.yRange[1] - worldY) / (this.yRange[1] - this.yRange[0])) * this.plotHeight;

        // Add margins to get screen position
        const screenX = plotX + this.margins.l;
        const screenY = plotY + this.margins.t;

        // Debug: verify round-trip accuracy
        if (this.debugMode) {
            const backToWorld = this.screenToWorld(screenX, screenY);
            const error = Math.sqrt(
                Math.pow(backToWorld.x - worldX, 2) +
                Math.pow(backToWorld.y - worldY, 2)
            );
            if (error > this.roundTripTolerance / this.pixelScale) {
                console.warn(`Round-trip error: ${error} units at (${worldX}, ${worldY})`);
            }
        }

        return {
            x: screenX + this.viewportOffset.x,
            y: screenY + this.viewportOffset.y
        };
    }

    /**
     * Screen to world coordinate conversion
     * Inverse of worldToScreen
     */
    screenToWorld(screenX, screenY) {
        // Remove viewport offset
        const localX = screenX - this.viewportOffset.x;
        const localY = screenY - this.viewportOffset.y;

        // Remove margins to get plot area position
        const plotX = localX - this.margins.l;
        const plotY = localY - this.margins.t;

        // Convert to world coordinates
        const worldX = this.xRange[0] + (plotX / this.plotWidth) * (this.xRange[1] - this.xRange[0]);
        const worldY = this.yRange[1] - (plotY / this.plotHeight) * (this.yRange[1] - this.yRange[0]);

        return { x: worldX, y: worldY };
    }

    /**
     * Get current pixel scale (pixels per world unit)
     * Used for maintaining CSS pixel contract
     */
    getPixelScale() {
        // Average of X and Y scales
        const xScale = this.plotWidth / (this.xRange[1] - this.xRange[0]);
        const yScale = this.plotHeight / (this.yRange[1] - this.yRange[0]);
        return (xScale + yScale) / 2;
    }

    /**
     * Set viewport parameters manually
     * Used when syncing with external controller
     */
    setViewport(xRange, yRange) {
        this.xRange = [...xRange];
        this.yRange = [...yRange];

        Plotly.relayout(this.containerId, {
            'xaxis.range': xRange,
            'yaxis.range': yRange
        });
    }

    /**
     * Update plot data efficiently
     * Uses Plotly.react for performance
     */
    updateData(traces, layoutUpdate = null) {
        if (layoutUpdate) {
            Plotly.react(this.containerId, traces, {
                ...this.plotDiv.layout,
                ...layoutUpdate
            });
        } else {
            Plotly.react(this.containerId, traces);
        }
    }

    /**
     * Restyle specific trace properties
     * More efficient than full update
     */
    restyle(update, traceIndices = null) {
        Plotly.restyle(this.containerId, update, traceIndices);
    }

    /**
     * Update layout properties
     */
    relayout(update) {
        Plotly.relayout(this.containerId, update);
    }

    /**
     * Create overlay div at exact CSS pixel position
     * Used for root markers and interaction zones
     */
    createOverlayAt(worldX, worldY, width = 20, height = 20) {
        const screen = this.worldToScreen(worldX, worldY);

        const overlay = document.createElement('div');
        overlay.style.position = 'absolute';
        overlay.style.left = `${screen.x - width/2}px`;
        overlay.style.top = `${screen.y - height/2}px`;
        overlay.style.width = `${width}px`;
        overlay.style.height = `${height}px`;
        overlay.style.pointerEvents = 'none';
        overlay.style.transform = 'translate3d(0,0,0)'; // Hardware acceleration

        // Store world position for later updates
        overlay.dataset.worldX = worldX;
        overlay.dataset.worldY = worldY;

        return overlay;
    }

    /**
     * Update overlay positions after viewport change
     */
    updateOverlayPositions(overlays) {
        for (const overlay of overlays) {
            const worldX = parseFloat(overlay.dataset.worldX);
            const worldY = parseFloat(overlay.dataset.worldY);
            const screen = this.worldToScreen(worldX, worldY);

            const width = overlay.offsetWidth;
            const height = overlay.offsetHeight;

            overlay.style.left = `${screen.x - width/2}px`;
            overlay.style.top = `${screen.y - height/2}px`;
        }
    }

    /**
     * Register event listener
     */
    on(eventType, callback) {
        if (this.listeners[eventType]) {
            this.listeners[eventType].add(callback);

            // Return unsubscribe function
            return () => this.off(eventType, callback);
        }
        console.warn(`Unknown event type: ${eventType}`);
    }

    /**
     * Unregister event listener
     */
    off(eventType, callback) {
        if (this.listeners[eventType]) {
            this.listeners[eventType].delete(callback);
        }
    }

    /**
     * Set up Plotly event listeners
     * Translates Plotly events to our standardized events
     */
    _setupPlotlyListeners() {
        // Relayout (pan, zoom)
        this.plotDiv.on('plotly_relayout', (eventData) => {
            this._handleRelayout(eventData);
        });

        // Window resize
        window.addEventListener('resize', () => {
            this._handleResize();
        });

        // Hover
        this.plotDiv.on('plotly_hover', (data) => {
            this._handleHover(data);
        });

        // Click
        this.plotDiv.on('plotly_click', (data) => {
            this._handleClick(data);
        });

        // If Plotly ever enters selection mode, immediately clear artifacts
        this.plotDiv.on('plotly_selected', () => this._clearSelectionArtifacts());
        this.plotDiv.on('plotly_selecting', () => this._clearSelectionArtifacts());
        this.plotDiv.on('plotly_deselect', () => this._clearSelectionArtifacts());
        // (no-op if selection never activates)
    }

    /**
     * Handle Plotly relayout event
     * Updates viewport and notifies listeners
     */
    _handleRelayout(eventData) {
        // Check if axis ranges changed
        let rangeChanged = false;

        if (eventData['xaxis.range[0]'] !== undefined) {
            this.xRange = [
                eventData['xaxis.range[0]'],
                eventData['xaxis.range[1]']
            ];
            rangeChanged = true;
        } else if (eventData['xaxis.range']) {
            this.xRange = [...eventData['xaxis.range']];
            rangeChanged = true;
        }

        if (eventData['yaxis.range[0]'] !== undefined) {
            this.yRange = [
                eventData['yaxis.range[0]'],
                eventData['yaxis.range[1]']
            ];
            rangeChanged = true;
        } else if (eventData['yaxis.range']) {
            this.yRange = [...eventData['yaxis.range']];
            rangeChanged = true;
        }

        if (rangeChanged) {
            this._syncViewport();

            // Notify listeners with standardized event
            const event = {
                type: 'relayout',
                xRange: [...this.xRange],
                yRange: [...this.yRange],
                pixelScale: this.getPixelScale(),
                plotlyData: eventData
            };

            this.listeners.relayout.forEach(cb => cb(event));
        }
    }

    /**
     * Handle window resize
     */
    _handleResize() {
        Plotly.Plots.resize(this.containerId);
        this._syncViewport();

        const event = {
            type: 'resize',
            width: this.plotWidth,
            height: this.plotHeight
        };

        this.listeners.resize.forEach(cb => cb(event));
    }

    /**
     * Handle hover event
     */
    _handleHover(data) {
        if (data.points && data.points.length > 0) {
            const point = data.points[0];
            const event = {
                type: 'hover',
                worldX: point.x,
                worldY: point.y,
                screenX: point.xaxis.l2p(point.x) + this.margins.l,
                screenY: point.yaxis.l2p(point.y) + this.margins.t,
                plotlyData: data
            };

            this.listeners.hover.forEach(cb => cb(event));
        }
    }

    /**
     * Clear any selection overlays and restore pan mode.
     * Defensive against accidental activation via keyboard or modebar.
     */
    _clearSelectionArtifacts() {
        // reset layout state
        Plotly.relayout(this.containerId, { dragmode: 'pan', selections: [] });

        // best-effort DOM cleanup for stale selection rects in Plotly's draglayer
        const dragLayer = this.plotDiv && this.plotDiv.querySelector
            ? this.plotDiv.querySelector('.draglayer')
            : null;
        if (dragLayer) {
            dragLayer.querySelectorAll('.select-outline, .select-box, .zoombox').forEach(el => el.remove());
        }
    }

    /**
     * Handle click event
     */
    _handleClick(data) {
        if (data.points && data.points.length > 0) {
            const point = data.points[0];
            const event = {
                type: 'click',
                worldX: point.x,
                worldY: point.y,
                screenX: point.xaxis.l2p(point.x) + this.margins.l,
                screenY: point.yaxis.l2p(point.y) + this.margins.t,
                plotlyData: data
            };

            this.listeners.click.forEach(cb => cb(event));
        }
    }

    /**
     * Sync viewport dimensions from Plotly
     */
    _syncViewport() {
        const layout = this.plotDiv.layout;

        if (layout) {
            // Update ranges
            this.xRange = layout.xaxis.range ? [...layout.xaxis.range] : this.xRange;
            this.yRange = layout.yaxis.range ? [...layout.yaxis.range] : this.yRange;

            // Update margins
            this.margins = layout.margin || this.margins;

            // Calculate plot dimensions
            const rect = this.plotDiv.getBoundingClientRect();
            this.plotWidth = rect.width - this.margins.l - this.margins.r;
            this.plotHeight = rect.height - this.margins.t - this.margins.b;

            // Update pixel scale
            this.pixelScale = this.getPixelScale();
        }
    }

    /**
     * Get current viewport info
     */
    getViewport() {
        return {
            xRange: [...this.xRange],
            yRange: [...this.yRange],
            width: this.plotWidth,
            height: this.plotHeight,
            margins: {...this.margins},
            pixelScale: this.pixelScale
        };
    }

    /**
     * Enable debug mode for coordinate verification
     */
    setDebugMode(enabled) {
        this.debugMode = enabled;
        if (enabled) {
            console.log('PlotlyViewportAdapter debug mode enabled');
            console.log('Current viewport:', this.getViewport());
        }
    }

    /**
     * Verify round-trip coordinate conversion
     * Returns maximum error in pixels
     */
    verifyRoundTrip(testPoints = null) {
        if (!testPoints) {
            // Generate test grid
            testPoints = [];
            for (let x = this.xRange[0]; x <= this.xRange[1]; x += (this.xRange[1] - this.xRange[0]) / 10) {
                for (let y = this.yRange[0]; y <= this.yRange[1]; y += (this.yRange[1] - this.yRange[0]) / 10) {
                    testPoints.push({ x, y });
                }
            }
        }

        let maxError = 0;

        for (const point of testPoints) {
            const screen = this.worldToScreen(point.x, point.y);
            const backToWorld = this.screenToWorld(screen.x, screen.y);

            const errorX = Math.abs(backToWorld.x - point.x) * this.pixelScale;
            const errorY = Math.abs(backToWorld.y - point.y) * this.pixelScale;
            const error = Math.sqrt(errorX * errorX + errorY * errorY);

            maxError = Math.max(maxError, error);

            if (error > this.roundTripTolerance) {
                console.warn(`Round-trip error ${error.toFixed(2)}px at (${point.x}, ${point.y})`);
            }
        }

        return maxError;
    }

    /**
     * Destroy and cleanup
     */
    destroy() {
        // Remove event listeners
        window.removeEventListener('resize', this._handleResize);

        // Clear Plotly
        Plotly.purge(this.containerId);

        // Clear listeners
        for (const set of Object.values(this.listeners)) {
            set.clear();
        }
    }
}

// Export for module systems
if (typeof module !== 'undefined' && module.exports) {
    module.exports = PlotlyViewportAdapter;
}