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
        <span className="inline-flex w-fit items-center rounded-full bg-surface-muted px-2.5 py-1 text-xs font-medium text-muted">
          {activeCount} {activeCount === 1 ? 'ativo' : 'ativos'} de {items.length}
        </span>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canEdit && onAdd ? (
          <form
            className="flex flex-col gap-2 rounded-xl border border-line bg-surface-muted p-3 sm:flex-row sm:items-end sm:p-4"
            onSubmit={async (event) => {
              event.preventDefault();
              const trimmed = newName.trim();
              if (!trimmed) return;
              await onAdd(trimmed);
              setNewName('');
            }}
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1">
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

        {addError ? <p className="text-sm text-error">{addError}</p> : null}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full min-w-0 sm:w-auto sm:flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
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
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-subtle hover:bg-surface-muted hover:text-muted"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-surface-muted p-1 text-xs">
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
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={cn(
                  'min-h-10 rounded-md px-2.5 font-medium transition-colors',
                  filter === key
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-muted hover:text-ink',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <p className="text-sm text-muted">Carregando…</p>
        ) : filtered.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line py-6 text-center text-sm text-muted">
            {items.length === 0 ? emptyMessage : 'Nenhum item encontrado para o filtro atual.'}
          </p>
        ) : (
          <div className="lg:max-h-96 lg:overflow-y-auto lg:pr-1">
            <ul className="grid gap-2 md:grid-cols-2">
              {filtered.map((item) => (
                <li
                  key={item.id}
                  className={cn(
                    'flex items-center justify-between gap-2 rounded-lg border p-3 text-sm',
                    item.ativo
                      ? 'border-line bg-surface text-ink'
                      : 'border-line bg-surface-muted text-muted',
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={cn(
                        'h-2 w-2 shrink-0 rounded-full',
                        item.ativo ? 'bg-active-dot' : 'bg-inactive-dot',
                      )}
                      aria-hidden="true"
                    />
                    <span className="wrap-anywhere">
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
          <p className="text-xs text-subtle">
            Exibindo {filtered.length} de {items.length}.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
