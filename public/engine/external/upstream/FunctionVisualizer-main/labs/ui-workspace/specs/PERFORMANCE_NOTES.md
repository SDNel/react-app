# Performance Notes (Lab)

- Use requestAnimationFrame for redraws; cancel previous RAF before queuing.
- Coalesce heavy work on transaction commit or explicit "Recompute now".
- Debounce slider-like UI changes (>= 80–120ms) to avoid thrash.
- HiDPI canvas: setTransform(dpr,0,0,dpr,0,0) and size via CSS pixels * dpr.
- Consider WebWorker offload for expensive math in the real app (factorization).
