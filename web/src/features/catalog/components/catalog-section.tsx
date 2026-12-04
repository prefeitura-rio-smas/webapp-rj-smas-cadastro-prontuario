import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export interface CatalogItem {
  id: number;
  nome: string;
  ativo: boolean;
}

type StatusFilter = 'all' | 'active' | 'inactive';

interface CatalogSectionProps {
  title: string;
  description: string;
  items: CatalogItem[];
  isLoading?: boolean;
  emptyMessage: string;
  searchPlaceholder: string;
  addLabel: string;
  addPlaceholder: string;
  inputId: string;
  canEdit: boolean;
  onAdd?: (nome: string) => Promise<unknown>;
  addPending?: boolean;
  addError?: string | null;
  onToggle?: (item: CatalogItem) => Promise<unknown>;
}

export function CatalogSection({
  title,
  description,
  items,
  isLoading = false,
  emptyMessage,
  searchPlaceholder,
  addLabel,
  addPlaceholder,
  inputId,
  canEdit,
  onAdd,
  addPending = false,
  addError = null,
  onToggle,
}: CatalogSectionProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [newName, setNewName] = useState('');

  const activeCount = useMemo(() => items.filter((item) => item.ativo).length, [items]);
  const inactiveCount = items.length - activeCount;

  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('pt-BR');
    return items.filter((item) => {
      if (filter === 'active' && !item.ativo) return false;
      if (filter === 'inactive' && item.ativo) return false;
      if (normalized && !item.nome.toLocaleLowerCase('pt-BR').includes(normalized)) return false;
      return true;
    });
  }, [items, query, filter]);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        <span className="inline-flex w-fit items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
          {activeCount} {activeCount === 1 ? 'ativo' : 'ativos'} de {items.length}
        </span>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canEdit && onAdd ? (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={async (event) => {
              event.preventDefault();
              const trimmed = newName.trim();
              if (!trimmed) return;
              await onAdd(trimmed);
              setNewName('');
            }}
          >
            <div className="flex min-w-56 flex-1 flex-col gap-1">
              <Label htmlFor={inputId}>{addLabel}</Label>
              <Input
                id={inputId}
                placeholder={addPlaceholder}
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                required
              />
            </div>
            <Button type="submit" disabled={addPending}>
              Adicionar
            </Button>
          </form>
        ) : null}

        {addError ? <p className="text-sm text-red-700">{addError}</p> : null}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-52 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <Input
              aria-label={searchPlaceholder}
              placeholder={searchPlaceholder}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="pl-9 pr-8"
            />
            {query ? (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs">
            {(
              [
                ['all', `Todos (${items.length})`],
                ['active', `Ativos (${activeCount})`],
                ['inactive', `Inativos (${inactiveCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={cn(
                  'rounded-md px-2.5 py-1 font-medium transition-colors',
                  filter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <p className="text-sm text-slate-600">Carregando…</p>
        ) : filtered.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-sm text-slate-600">
            {items.length === 0 ? emptyMessage : 'Nenhum item encontrado para o filtro atual.'}
          </p>
        ) : (
          <div className="max-h-96 overflow-y-auto pr-1">
            <ul className="grid gap-2 sm:grid-cols-2">
              {filtered.map((item) => (
                <li
                  key={item.id}
                  className={cn(
                    'flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm',
                    item.ativo
                      ? 'border-slate-200 bg-white text-slate-800'
                      : 'border-slate-200 bg-slate-50 text-slate-400',
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={cn(
                        'h-2 w-2 shrink-0 rounded-full',
                        item.ativo ? 'bg-emerald-500' : 'bg-slate-300',
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate" title={item.nome}>
                      {item.nome}
                    </span>
                  </div>
                  {canEdit && onToggle ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="shrink-0"
                      onClick={() => void onToggle(item)}
                    >
                      {item.ativo ? 'Desativar' : 'Ativar'}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        )}

        {query || filter !== 'all' ? (
          <p className="text-xs text-slate-500">
            Exibindo {filtered.length} de {items.length}.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
