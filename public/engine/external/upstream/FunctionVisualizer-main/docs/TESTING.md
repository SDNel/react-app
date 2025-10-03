# Local Testing

## Prereqs
- Node.js (v18+ recommended)
- macOS: `brew install node` or use `nvm`

## Run unit tests (Node)
```
node test/run.js
```
Expect a summary like `N passed, 0 failed`.

## Manual smoke tests (browser)
- Start a static server from repo root:
```
python3 -m http.server 8000
```
- Open `http://localhost:8000/demo/index.html`
- Interactions:
  - Space+Drag pan, Wheel zoom
  - Arrows nudge selected/hovered root; Shift+Arrows for larger step
  - Click to select; Inspector shows X or A/B fields; Enter to commit, ESC to clear
  - Factorize button logs coefficients, factors, and diagnostics to console

## Notes
- The controller owns pixelScale; tests calling `ctrl.setPixelScale(...)` should keep pixel math consistent with operations.
- No bundler required for tests.
