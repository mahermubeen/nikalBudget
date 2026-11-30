// Open/close state for an add-or-edit dialog: replaces a "show" flag plus an
// "editing" item per entity (audit finding F-013).
import { useState } from "react";

export function useEditor<T>() {
  const [state, setState] = useState<{ open: boolean; editing: T | null }>({ open: false, editing: null });
  return {
    open: state.open,
    editing: state.editing,
    add: () => setState({ open: true, editing: null }),
    edit: (item: T) => setState({ open: true, editing: item }),
    close: () => setState({ open: false, editing: null }),
    /** For a dialog's onOpenChange: closing also forgets the edited item. */
    onOpenChange: (open: boolean) => setState((s) => (open ? { ...s, open } : { open: false, editing: null })),
  };
}
