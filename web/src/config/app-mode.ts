// Separa o site público de cadastro do painel de administração a partir do mesmo código.
// `vite build --mode cadastro` e `vite build --mode admin` geram sites independentes;
// dev, testes e o build padrão mantêm todas as rotas (`all`).
export type AppMode = 'all' | 'cadastro' | 'admin';

export function resolveAppMode(mode: string): AppMode {
  return mode === 'cadastro' || mode === 'admin' ? mode : 'all';
}

const CADASTRO_PREFIXES = ['/cadastro', '/minhas-solicitacoes', '/solicitar'];

function matches(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isCadastroPath(pathname: string): boolean {
  return CADASTRO_PREFIXES.some((prefix) => matches(pathname, prefix));
}

// Devolve para onde redirecionar quando a rota não pertence ao site atual (ou null se pertence).
export function modeRedirect(mode: AppMode, pathname: string): '/cadastro' | '/' | null {
  if (mode === 'cadastro') return isCadastroPath(pathname) ? null : '/cadastro';
  if (mode === 'admin') return isCadastroPath(pathname) ? '/' : null;
  return null;
}
