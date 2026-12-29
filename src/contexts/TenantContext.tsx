import React, { createContext, useContext, useMemo } from 'react';
import { Empresa, ModuloSistema, QuotasEmpresa, TrialModuloResumo } from '../types';
import { empresaPossuiModulo, resolverModulosAtivosEmpresa } from '../config/modulesCatalog';

interface TenantContextValue {
  empresa: Empresa | null;
  modulosAtivos: ModuloSistema[];
  hasModule: (modulo: ModuloSistema) => boolean;
  isSuperAdmin: boolean;
  quotas: QuotasEmpresa | null;
  trialsAtivos: TrialModuloResumo[];
  refreshTenantContext: () => Promise<void>;
}

const noopRefresh = async () => {};

const TenantContext = createContext<TenantContextValue>({
  empresa: null,
  modulosAtivos: ['core_pdv'],
  hasModule: (modulo) => modulo === 'core_pdv',
  isSuperAdmin: false,
  quotas: null,
  trialsAtivos: [],
  refreshTenantContext: noopRefresh,
});

interface TenantProviderProps {
  empresa: Empresa | null;
  isSuperAdmin?: boolean;
  quotas?: QuotasEmpresa | null;
  trialsAtivos?: TrialModuloResumo[];
  refreshTenantContext?: () => Promise<void>;
  children: React.ReactNode;
}

export const TenantProvider: React.FC<TenantProviderProps> = ({
  empresa,
  isSuperAdmin = false,
  quotas = null,
  trialsAtivos = [],
  refreshTenantContext = noopRefresh,
  children,
}) => {
  const modulosAtivos = useMemo(() => resolverModulosAtivosEmpresa(empresa), [empresa]);

  const value = useMemo<TenantContextValue>(
    () => ({
      empresa,
      modulosAtivos,
      hasModule: (modulo: ModuloSistema) => empresaPossuiModulo(empresa, modulo),
      isSuperAdmin,
      quotas,
      trialsAtivos,
      refreshTenantContext,
    }),
    [empresa, modulosAtivos, isSuperAdmin, quotas, trialsAtivos, refreshTenantContext]
  );

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
};

export function useTenant(): TenantContextValue {
  return useContext(TenantContext);
}

export function useModules() {
  const { modulosAtivos, hasModule, empresa, quotas, trialsAtivos, refreshTenantContext } = useContext(TenantContext);
  return { modulosAtivos, hasModule, empresa, quotas, trialsAtivos, refreshTenantContext };
}

interface FeatureGateProps {
  module: ModuloSistema;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

export const FeatureGate: React.FC<FeatureGateProps> = ({
  module,
  fallback = null,
  children,
}) => {
  const { hasModule } = useModules();
  if (!hasModule(module)) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
};
