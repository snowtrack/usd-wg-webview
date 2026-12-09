// What a host page can subscribe to through the automation object: the stage changed
// (loaded, or edited by a variant or payload change) or the selected prim changed.
export type AutomationChange = "stage" | "selection";

const changeListeners = new Set<(change: AutomationChange) => void>();

/** Adds a listener. Returns a function that removes it. Past changes are not replayed. */
export function onAutomationChange(listener: (change: AutomationChange) => void): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

export function notifyAutomationChange(change: AutomationChange): void {
  for (const listener of changeListeners) {
    listener(change);
  }
}
