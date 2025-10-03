// labs/ui-workspace/mocks/mock-controller.js
export class MockController {
  constructor(pixelScale = 50, viewportOffset = { x: 400, y: 300 }) {
    this.pixelScale = pixelScale;
    this.viewportOffset = { ...viewportOffset };
  }
  setPixelScale(ps) {
    if (ps > 0) this.pixelScale = ps;
  }
  setViewportOffset(x, y) {
    this.viewportOffset = { x, y };
  }
  screenToWorld(screenX, screenY) {
    return {
      x: (screenX - this.viewportOffset.x) / this.pixelScale,
      y: -(screenY - this.viewportOffset.y) / this.pixelScale
    };
  }
  worldToScreen(wx, wy) {
    return {
      x: wx * this.pixelScale + this.viewportOffset.x,
      y: -wy * this.pixelScale + this.viewportOffset.y
    };
  }
}
