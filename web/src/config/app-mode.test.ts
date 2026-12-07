import { describe, expect, it } from 'vitest';

import { isCadastroPath, modeRedirect, resolveAppMode } from '@/config/app-mode';

describe('modos do app (cadastro x painel)', () => {
  it('só trata cadastro e admin como modos dedicados', () => {
    expect(resolveAppMode('cadastro')).toBe('cadastro');
    expect(resolveAppMode('admin')).toBe('admin');
    expect(resolveAppMode('production')).toBe('all');
    expect(resolveAppMode('development')).toBe('all');
    expect(resolveAppMode('test')).toBe('all');
  });

  it('site de cadastro serve só o formulário e o acompanhamento das próprias solicitações', () => {
    expect(modeRedirect('cadastro', '/cadastro')).toBeNull();
    expect(modeRedirect('cadastro', '/minhas-solicitacoes')).toBeNull();
    expect(modeRedirect('cadastro', '/')).toBe('/cadastro');
    expect(modeRedirect('cadastro', '/admin')).toBe('/cadastro');
    expect(modeRedirect('cadastro', '/admin/usuarios')).toBe('/cadastro');
    expect(modeRedirect('cadastro', '/gestor/solicitacoes')).toBe('/cadastro');
  });

  it('painel admin não serve o formulário de cadastro', () => {
    expect(modeRedirect('admin', '/')).toBeNull();
    expect(modeRedirect('admin', '/admin/painel')).toBeNull();
    expect(modeRedirect('admin', '/gestor')).toBeNull();
    expect(modeRedirect('admin', '/cadastro')).toBe('/');
    expect(modeRedirect('admin', '/minhas-solicitacoes')).toBe('/');
    expect(modeRedirect('admin', '/solicitar')).toBe('/');
  });

  it('modo all mantém todas as rotas (dev, testes e build padrão)', () => {
    expect(modeRedirect('all', '/cadastro')).toBeNull();
    expect(modeRedirect('all', '/admin')).toBeNull();
  });

  it('não confunde prefixos parecidos', () => {
    expect(isCadastroPath('/cadastro-antigo')).toBe(false);
    expect(isCadastroPath('/cadastro/')).toBe(true);
  });
});
