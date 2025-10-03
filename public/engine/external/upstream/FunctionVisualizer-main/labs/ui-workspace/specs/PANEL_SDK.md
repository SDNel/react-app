
### `labs/ui-workspace/specs/PANEL_SDK.md`
```markdown
# Panel SDK (Lab)

All built-in panels implement this minimal shape so we can swap docking tech later.

```ts
export interface PanelProps {
  registry: any;        // mock registry in lab
  controller: any;      // mock controller in lab
  workspace: any;       // loaded workspace JSON
  onCommand?: (cmd: any) => void; // UI->app commands if needed
}

export interface PanelLifecycle {
  mount(container: HTMLElement): void;
  unmount(): void;
  onResize(w: number, h: number): void;
}
