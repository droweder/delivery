-- Migration Etapa 10: Separação de Acessos (Colaboradores vs Gerentes vs Proprietários)
-- 1. Atualiza permissões base de ATENDENTE_PDV já existentes (remove acessarCadastros)
--    Obs.: atribuições extras via delivery.user_role_assignments são preservadas.
UPDATE delivery.usuarios
SET permissoes = jsonb_set(COALESCE(permissoes, '{}'::jsonb), '{acessarCadastros}', 'false'::jsonb, true)
WHERE perfil = 'ATENDENTE_PDV'
  AND COALESCE((permissoes->>'acessarCadastros')::boolean, false) = true;

-- 2. Garante que GERENTE não tenha gerenciarUsuarios ativo na permissão base
UPDATE delivery.usuarios
SET permissoes = jsonb_set(COALESCE(permissoes, '{}'::jsonb), '{gerenciarUsuarios}', 'false'::jsonb, true)
WHERE perfil = 'GERENTE'
  AND COALESCE((permissoes->>'gerenciarUsuarios')::boolean, false) = true;

-- 3. Reaplica revogação de acesso direto anônimo (anon) no schema delivery
REVOKE ALL ON ALL TABLES IN SCHEMA delivery FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA delivery FROM anon;
REVOKE ALL ON ALL ROUTINES IN SCHEMA delivery FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA delivery REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA delivery REVOKE ALL ON SEQUENCES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA delivery REVOKE ALL ON ROUTINES FROM anon;

NOTIFY pgrst, 'reload schema';
