"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

interface HeaderContextValue {
  setWorkspace: (editing: boolean, onBack?: (() => void) | null) => void;
}

const HeaderContext = createContext<HeaderContextValue | null>(null);

/** Context retained for editor integrations; route headers are rendered by each page. */
export function AppHeaderProvider({ children }: { children: ReactNode }) {
  const [, setWorkspaceState] = useState({ editing: false, onBack: null as (() => void) | null });
  const setWorkspace = useCallback((editing: boolean, onBack: (() => void) | null = null) => {
    setWorkspaceState({ editing, onBack });
  }, []);

  return <HeaderContext.Provider value={{ setWorkspace }}>{children}</HeaderContext.Provider>;
}

export function useAppHeader(): HeaderContextValue {
  const context = useContext(HeaderContext);
  if (!context) throw new Error("useAppHeader must be used inside AppHeaderProvider");
  return context;
}
