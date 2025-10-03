# Registry Event Contract (Lab)

**Goals**: deterministic updates; coalesced recompute; origin stamps to avoid loops.

## Types
```ts
type ChangeOrigin = 'ui' | 'controller' | 'external';

type AtomicChange =
  | { type:'add';    id:string; cluster:any; origin:ChangeOrigin }
  | { type:'remove'; id:string;              origin:ChangeOrigin }
  | { type:'update'; id:string; fields:Record<string,unknown>; origin:ChangeOrigin }
  | { type:'clear';                      origin:ChangeOrigin };

type RegistryChange =
  | AtomicChange
  | { type:'batch'; origin:ChangeOrigin; changes: AtomicChange[] };
