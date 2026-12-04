export type RequestTypeFilter = 'cadastro' | 'alteracao';

export function readRequestTypeFilter(value: unknown): RequestTypeFilter | undefined {
  return value === 'cadastro' || value === 'alteracao' ? value : undefined;
}

export function matchesRequestType(value: string | null, filter: RequestTypeFilter): boolean {
  return value?.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu, '') === filter;
}
