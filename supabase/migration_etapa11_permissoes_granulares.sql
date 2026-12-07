-- Etapa 11: Permissões granulares para as telas desmembradas
-- Backfill seguro em JSONB mantendo compatibilidade com quem já tinha acesso anterior.

UPDATE delivery.usuarios
SET permissoes = COALESCE(permissoes, '{}'::jsonb)
  || jsonb_build_object(
    'operarCaixaBalcao', COALESCE((permissoes->>'operarCaixaBalcao')::boolean, COALESCE((permissoes->>'realizarAcertoCaixa')::boolean, false) OR perfil IN ('ADMIN', 'SUPER_ADMIN', 'GERENTE')),
    'gerenciarJornadas', COALESCE((permissoes->>'gerenciarJornadas')::boolean, COALESCE((permissoes->>'realizarAcertoCaixa')::boolean, false) OR perfil IN ('ADMIN', 'SUPER_ADMIN', 'GERENTE')),
    'gerenciarContasReceber', COALESCE((permissoes->>'gerenciarContasReceber')::boolean, COALESCE((permissoes->>'realizarAcertoCaixa')::boolean, false) OR perfil IN ('ADMIN', 'SUPER_ADMIN', 'GERENTE')),
    'gerenciarContasPagar', COALESCE((permissoes->>'gerenciarContasPagar')::boolean, perfil IN ('ADMIN', 'SUPER_ADMIN')),
    'verDreFinanceiro', COALESCE((permissoes->>'verDreFinanceiro')::boolean, perfil IN ('ADMIN', 'SUPER_ADMIN')),
    'configurarRegrasNegocio', COALESCE((permissoes->>'configurarRegrasNegocio')::boolean, perfil IN ('ADMIN', 'SUPER_ADMIN'))
  );

UPDATE delivery.roles
SET permissions = COALESCE(permissions, '{}'::jsonb)
  || jsonb_build_object(
    'operarCaixaBalcao', COALESCE((permissions->>'operarCaixaBalcao')::boolean, COALESCE((permissions->>'realizarAcertoCaixa')::boolean, false)),
    'gerenciarJornadas', COALESCE((permissions->>'gerenciarJornadas')::boolean, COALESCE((permissions->>'realizarAcertoCaixa')::boolean, false)),
    'gerenciarContasReceber', COALESCE((permissions->>'gerenciarContasReceber')::boolean, COALESCE((permissions->>'realizarAcertoCaixa')::boolean, false)),
    'gerenciarContasPagar', COALESCE((permissions->>'gerenciarContasPagar')::boolean, false),
    'verDreFinanceiro', COALESCE((permissions->>'verDreFinanceiro')::boolean, false),
    'configurarRegrasNegocio', COALESCE((permissions->>'configurarRegrasNegocio')::boolean, false)
  );
