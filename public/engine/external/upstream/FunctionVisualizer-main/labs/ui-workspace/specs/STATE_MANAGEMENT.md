# State Management (Lab)

- **Authoritative objects**: MockRegistry (data), MockController (viewport).
- **UI state** (panel visibility, dropdowns) lives in the lab prototype (vanilla JS for now).
- Future React integration: keep model/controller out of React state; expose via Context; panels subscribe to registry/controller.
- **Transactions**: batch updates to avoid repeated recompute.
