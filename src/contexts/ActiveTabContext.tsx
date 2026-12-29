import React, { createContext, useContext } from 'react';

const ActiveTabContext = createContext<boolean>(true);

interface ActiveTabProviderProps {
  isActive: boolean;
  children: React.ReactNode;
}

/**
 * Provides active-tab visibility state to mounted screen subtrees so portals
 * and global listeners know whether their screen instance is currently active.
 */
export const ActiveTabProvider: React.FC<ActiveTabProviderProps> = ({
  isActive,
  children,
}) => {
  return (
    <ActiveTabContext.Provider value={isActive}>
      {children}
    </ActiveTabContext.Provider>
  );
};

/**
 * Returns whether the current component sits inside an active tab container.
 * Defaults to `true` when rendered outside of an `ActiveTabProvider`.
 */
export function useIsTabActive(): boolean {
  return useContext(ActiveTabContext);
}
