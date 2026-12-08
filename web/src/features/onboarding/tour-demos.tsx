import {
  Bell,
  Building2,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileSpreadsheet,
  KeyRound,
  MailCheck,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/status-badge';
import type { RequestStatus } from '@/types/api';

interface DemoRequest {
  id: number;
  protocolo: string;
  nome: string;
  email: string;
  unidade: string;
  profissao: string;
  status: RequestStatus;
}

const INITIAL_DEMO_REQUESTS: DemoRequest[] = [
  {
    id: 1,
    protocolo: 'PRT-2026-104',
    nome: 'Maria Souza',
    email: 'maria.souza@prefeitura.rio',
    unidade: 'CRAS Centro',
    profissao: 'Assistente Social',
    status: 'PENDENTE',
  },
  {
    id: 2,
    protocolo: 'PRT-2026-105',
    nome: 'João Lima',
    email: 'joao.lima@prefeitura.rio',
    unidade: 'CREAS Sul',
    profissao: 'Psicólogo(a)',
    status: 'EM_ANDAMENTO',
  },
  {
    id: 3,
    protocolo: 'PRT-2026-106',
    nome: 'Ana Costa',
    email: 'ana.costa@prefeitura.rio',
    unidade: 'Abrigo Norte',
    profissao: 'Educador(a) Social',
    status: 'FEITO',
  },
];

export function DemoBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold text-brand">
      <Sparkles className="size-3" aria-hidden="true" />
      Demo interativa · dados fictícios
    </span>
  );
}

export function OverviewDemo({
  orgLabel,
  mode,
}: {
  orgLabel: string;
  mode: 'gestor' | 'admin_orgao' | 'master';
}) {
  const [selectedMetric, setSelectedMetric] = useState<'pendentes' | 'andamento' | 'feitas'>('pendentes');

  const metricHint: Record<typeof selectedMetric, string> = {
    pendentes: 'Clique no indicador "Pendentes" no painel real para abrir a fila já filtrada apenas pelo que aguarda atendimento.',
    andamento: 'Solicitações "Em andamento" mostram o que a equipe já começou a cadastrar no Prontuário Social.',
    feitas: 'Quando marcada como "Feita", o solicitante recebe um e-mail automático confirmando a conclusão.',
  };

  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface-muted/40 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-ink">
          {mode === 'master' ? 'Visão global da rede' : `Resumo de ${orgLabel}`}
        </p>
        <DemoBadge />
      </div>

      <div className="grid grid-cols-3 gap-2">
        {(
          [
            { key: 'pendentes', label: 'Pendentes', value: mode === 'master' ? '14' : '4', accent: 'text-amber-700 dark:text-amber-300' },
            { key: 'andamento', label: 'Em andamento', value: mode === 'master' ? '6' : '2', accent: 'text-brand' },
            { key: 'feitas', label: 'Concluídas', value: mode === 'master' ? '128' : '31', accent: 'text-success' },
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setSelectedMetric(item.key)}
            aria-pressed={selectedMetric === item.key}
            className={`rounded-lg border p-2.5 text-left transition-colors ${
              selectedMetric === item.key
                ? 'border-brand bg-surface shadow-xs'
                : 'border-line bg-surface/70 hover:bg-surface'
            }`}
          >
            <p className="text-[11px] text-muted">{item.label}</p>
            <p className={`text-lg font-bold ${item.accent}`}>{item.value}</p>
          </button>
        ))}
      </div>

      <p className="rounded-lg border border-line bg-surface p-2.5 text-xs leading-relaxed text-ink">
        {metricHint[selectedMetric]}
      </p>

      {mode === 'admin_orgao' && (
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg border border-line bg-surface p-2.5">
            <p className="text-muted">Unidades ativas</p>
            <p className="font-semibold text-ink">12 equipamentos</p>
          </div>
          <div className="rounded-lg border border-line bg-surface p-2.5">
            <p className="text-muted">Profissões ativas</p>
            <p className="font-semibold text-ink">8 tipos cadastrados</p>
          </div>
        </div>
      )}

      {mode === 'master' && (
        <div className="flex items-center justify-between rounded-lg border border-line bg-surface px-3 py-2 text-xs">
          <span className="flex items-center gap-1.5 font-medium text-ink">
            <ShieldCheck className="size-4 text-success" aria-hidden="true" />
            Saúde do sistema (SQLite + fila de e-mails)
          </span>
          <span className="rounded-full bg-success-soft px-2 py-0.5 font-semibold text-success">Saudável</span>
        </div>
      )}
    </div>
  );
}

export function QueueFilterExportDemo() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'TODOS' | RequestStatus>('TODOS');
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const filtered = INITIAL_DEMO_REQUESTS.filter((item) => {
    if (statusFilter !== 'TODOS' && item.status !== statusFilter) return false;
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return (
      item.protocolo.toLowerCase().includes(term) ||
      item.nome.toLowerCase().includes(term) ||
      item.unidade.toLowerCase().includes(term) ||
      item.email.toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface-muted/40 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-ink">Experimente filtrar e exportar</p>
        <DemoBadge />
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
        <Input
          aria-label="Buscar na demo da fila"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Digite Maria, CRAS ou PRT-2026-105..."
          className="h-9 pl-8 text-xs"
        />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { value: 'TODOS', label: 'Todos (3)' },
            { value: 'PENDENTE', label: 'Pendentes' },
            { value: 'EM_ANDAMENTO', label: 'Em andamento' },
            { value: 'FEITO', label: 'Concluídas' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => setStatusFilter(tab.value)}
            aria-pressed={statusFilter === tab.value}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              statusFilter === tab.value
                ? 'bg-brand text-white'
                : 'border border-line bg-surface text-muted hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="space-y-1.5">
        {filtered.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line bg-surface p-3 text-center text-xs text-muted">
            Nenhuma solicitação na demo para este filtro.
          </p>
        ) : (
          filtered.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <p className="font-semibold text-ink">{item.nome}</p>
                <p className="text-[11px] text-muted">
                  {item.protocolo} · {item.unidade}
                </p>
              </div>
              <StatusBadge status={item.status} />
            </div>
          ))
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
        <span className="text-[11px] text-muted">
          Mostrando {filtered.length} de {INITIAL_DEMO_REQUESTS.length}
        </span>
        <div className="flex gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-xs"
            onClick={() =>
              setExportNotice(`CSV simulado com ${filtered.length} registro(s) — registrado na auditoria LGPD.`)
            }
          >
            <FileSpreadsheet className="size-3.5" aria-hidden="true" />
            Simular CSV
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-xs"
            onClick={() =>
              setExportNotice(`JSON simulado com ${filtered.length} registro(s) — pronto para integração.`)
            }
          >
            <Download className="size-3.5" aria-hidden="true" />
            Simular JSON
          </Button>
        </div>
      </div>

      {exportNotice && (
        <p role="status" className="rounded-lg bg-success-soft px-3 py-2 text-xs text-success">
          {exportNotice}
        </p>
      )}
    </div>
  );
}

export function RequestWorkflowDemo() {
  const [status, setStatus] = useState<RequestStatus>('PENDENTE');
  const [copied, setCopied] = useState(false);
  const [noteInput, setNoteInput] = useState('');
  const [history, setHistory] = useState<string[]>([
    'Solicitação criada pelo formulário público (CRAS Centro)',
  ]);

  function handleCopy() {
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleSaveNote() {
    const trimmed = noteInput.trim() || 'Dados conferidos com a coordenação da unidade.';
    setHistory((prev) => [`Observação interna: "${trimmed}"`, ...prev]);
    setNoteInput('');
  }

  function handleTransition(next: RequestStatus) {
    setStatus(next);
    const label = next === 'EM_ANDAMENTO' ? 'Em andamento' : next === 'FEITO' ? 'Feita' : 'Pendente';
    setHistory((prev) => [
      next === 'FEITO'
        ? `Status alterado para ${label} · E-mail automático de conclusão enfileirado`
        : `Status alterado para ${label}`,
      ...prev,
    ]);
  }

  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface-muted/40 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-ink">PRT-2026-104 · Maria Souza</p>
          <p className="text-[11px] text-muted">Assistente Social · CRAS Centro</p>
        </div>
        <StatusBadge status={status} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs">
        <span className="truncate text-ink">maria.souza@prefeitura.rio</span>
        <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={handleCopy}>
          {copied ? (
            <>
              <Check className="size-3.5 text-success" aria-hidden="true" />
              Copiado!
            </>
          ) : (
            <>
              <ClipboardCopy className="size-3.5" aria-hidden="true" />
              Copiar e-mail
            </>
          )}
        </Button>
      </div>

      <div className="flex gap-1.5">
        <Input
          aria-label="Observação interna de demonstração"
          value={noteInput}
          onChange={(event) => setNoteInput(event.target.value)}
          placeholder="Escreva uma observação interna..."
          className="h-8 text-xs"
        />
        <Button type="button" variant="outline" size="sm" className="h-8 shrink-0 px-2.5 text-xs" onClick={handleSaveNote}>
          Salvar obs
        </Button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <Button
          type="button"
          variant={status === 'EM_ANDAMENTO' ? 'default' : 'outline'}
          size="sm"
          className="h-8 px-2.5 text-xs"
          onClick={() => handleTransition('EM_ANDAMENTO')}
        >
          Em andamento
        </Button>
        <Button
          type="button"
          variant={status === 'FEITO' ? 'default' : 'outline'}
          size="sm"
          className="h-8 px-2.5 text-xs"
          onClick={() => handleTransition('FEITO')}
        >
          <CheckCircle2 className="size-3.5" aria-hidden="true" />
          Marcar como Feita
        </Button>
      </div>

      {status === 'FEITO' && (
        <p role="status" className="flex items-center gap-1.5 rounded-lg bg-success-soft px-3 py-2 text-xs text-success">
          <MailCheck className="size-4 shrink-0" aria-hidden="true" />
          E-mail automático de conclusão disparado para Maria Souza!
        </p>
      )}

      <div className="space-y-1 rounded-lg border border-line bg-surface p-2.5">
        <p className="text-[11px] font-semibold text-muted">Histórico de alterações (auditoria)</p>
        <ul className="space-y-1 text-[11px] text-ink">
          {history.slice(0, 3).map((entry, idx) => (
            <li key={`${entry}-${idx}`} className="flex items-start gap-1.5">
              <span className="mt-1 size-1.5 shrink-0 rounded-full bg-brand" aria-hidden="true" />
              <span>{entry}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function CatalogDemo() {
  const [units, setUnits] = useState([
    { id: 1, name: 'CRAS Centro', active: true },
    { id: 2, name: 'CREAS Sul', active: true },
    { id: 3, name: 'Unidade Piloto (antiga)', active: false },
  ]);
  const [newUnit, setNewUnit] = useState('');

  function addUnit() {
    const label = newUnit.trim() || 'CRAS Maré';
    setUnits((prev) => [{ id: Date.now(), name: label, active: true }, ...prev]);
    setNewUnit('');
  }

  function toggleUnit(id: number) {
    setUnits((prev) => prev.map((u) => (u.id === id ? { ...u, active: !u.active } : u)));
  }

  const activeCount = units.filter((u) => u.active).length;

  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface-muted/40 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <Building2 className="size-3.5 text-brand" aria-hidden="true" />
          Simulador de Unidades do Órgão
        </p>
        <DemoBadge />
      </div>

      <div className="flex gap-1.5">
        <Input
          aria-label="Nome da unidade de demonstração"
          value={newUnit}
          onChange={(event) => setNewUnit(event.target.value)}
          placeholder="Ex: CRAS Maré"
          className="h-8 text-xs"
        />
        <Button type="button" size="sm" className="h-8 shrink-0 px-2.5 text-xs" onClick={addUnit}>
          <Plus className="size-3.5" aria-hidden="true" />
          Adicionar
        </Button>
      </div>

      <div className="space-y-1.5">
        {units.slice(0, 4).map((unit) => (
          <div
            key={unit.id}
            className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs"
          >
            <span className={unit.active ? 'font-medium text-ink' : 'text-muted line-through'}>
              {unit.name}
            </span>
            <button
              type="button"
              onClick={() => toggleUnit(unit.id)}
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                unit.active
                  ? 'bg-success-soft text-success hover:opacity-80'
                  : 'bg-surface-muted text-muted hover:text-ink'
              }`}
            >
              {unit.active ? 'Ativa no formulário' : 'Desativada'}
            </button>
          </div>
        ))}
      </div>

      <p className="text-[11px] text-muted">
        Prévia pública: <strong className="text-ink">{activeCount} unidade(s)</strong> disponíveis para seleção no formulário de cadastro.
      </p>
    </div>
  );
}

export function FormBuilderDemo() {
  const [requireMatricula, setRequireMatricula] = useState(true);
  const [showTurno, setShowTurno] = useState(false);

  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface-muted/40 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <SlidersHorizontal className="size-3.5 text-brand" aria-hidden="true" />
          Editor de Formulário (prévia ao vivo)
        </p>
        <DemoBadge />
      </div>

      <div className="grid gap-1.5">
        <label className="flex cursor-pointer items-center justify-between rounded-lg border border-line bg-surface px-3 py-2 text-xs">
          <span className="text-ink">Exigir campo &ldquo;Matrícula funcional&rdquo;</span>
          <input
            type="checkbox"
            checked={requireMatricula}
            onChange={(event) => setRequireMatricula(event.target.checked)}
            className="size-4 accent-brand"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between rounded-lg border border-line bg-surface px-3 py-2 text-xs">
          <span className="text-ink">Adicionar pergunta extra: &ldquo;Turno de trabalho&rdquo;</span>
          <input
            type="checkbox"
            checked={showTurno}
            onChange={(event) => setShowTurno(event.target.checked)}
            className="size-4 accent-brand"
          />
        </label>
      </div>

      <div className="space-y-2 rounded-lg border border-dashed border-brand/40 bg-surface p-3 text-xs">
        <p className="text-[11px] font-semibold text-brand">Como o solicitante verá o formulário:</p>
        <div className="grid gap-1.5">
          <div className="rounded border border-line bg-surface-muted/40 px-2.5 py-1.5 text-muted">
            Nome completo <span className="text-error">*</span>
          </div>
          <div className="rounded border border-line bg-surface-muted/40 px-2.5 py-1.5 text-muted">
            Matrícula funcional {requireMatricula ? <span className="text-error">*</span> : <span>(opcional)</span>}
          </div>
          {showTurno && (
            <div className="rounded border border-brand/50 bg-brand-soft/40 px-2.5 py-1.5 font-medium text-brand">
              Turno de trabalho (Manhã / Tarde / Plantão) — pergunta extra ativa!
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function UserCreationDemo() {
  const [perfil, setPerfil] = useState<'admin_orgao' | 'gestor'>('gestor');
  const [simulated, setSimulated] = useState(false);

  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface-muted/40 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <UserPlus className="size-3.5 text-brand" aria-hidden="true" />
          Fluxo de criação de conta
        </p>
        <DemoBadge />
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => {
            setPerfil('gestor');
            setSimulated(false);
          }}
          className={`rounded-md px-2.5 py-1 text-xs font-medium ${
            perfil === 'gestor' ? 'bg-brand text-white' : 'border border-line bg-surface text-muted'
          }`}
        >
          Gestor local
        </button>
        <button
          type="button"
          onClick={() => {
            setPerfil('admin_orgao');
            setSimulated(false);
          }}
          className={`rounded-md px-2.5 py-1 text-xs font-medium ${
            perfil === 'admin_orgao' ? 'bg-brand text-white' : 'border border-line bg-surface text-muted'
          }`}
        >
          Administrador de órgão
        </button>
      </div>

      <Button type="button" size="sm" className="h-8 w-full text-xs" onClick={() => setSimulated(true)}>
        Simular criação de {perfil === 'gestor' ? 'Gestor local' : 'Administrador de órgão'}
      </Button>

      {simulated && (
        <ol role="status" className="space-y-1.5 rounded-lg border border-line bg-surface p-3 text-xs text-ink">
          <li className="flex items-center gap-2">
            <CheckCircle2 className="size-3.5 shrink-0 text-success" aria-hidden="true" />
            <span>1. Senha temporária gerada automaticamente (6 primeiros dígitos do CPF).</span>
          </li>
          <li className="flex items-center gap-2">
            <MailCheck className="size-3.5 shrink-0 text-success" aria-hidden="true" />
            <span>2. E-mail de boas-vindas enviado com link do painel (sem expor CPF/senha).</span>
          </li>
          <li className="flex items-center gap-2">
            <KeyRound className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
            <span>3. No 1º login, o usuário troca para uma senha forte e inicia este tour.</span>
          </li>
        </ol>
      )}
    </div>
  );
}

export function AuditLgpdDemo() {
  const [anonymized, setAnonymized] = useState(false);

  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface-muted/40 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <ShieldAlert className="size-3.5 text-brand" aria-hidden="true" />
          Auditoria e Anonimização (LGPD)
        </p>
        <DemoBadge />
      </div>

      <div className="rounded-lg border border-line bg-surface p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-ink">
            {anonymized ? '[Anonimizado LGPD]' : 'Carlos Eduardo Silva'}
          </span>
          <span className="text-[11px] text-muted">PRT-2026-089</span>
        </div>
        <p className="mt-1 text-[11px] text-muted">
          E-mail: {anonymized ? 'anonimizado@lgpd.invalid' : 'carlos.silva@prefeitura.rio'} · CPF:{' '}
          {anonymized ? '—' : '***.456.789-**'}
        </p>
      </div>

      <Button
        type="button"
        variant={anonymized ? 'outline' : 'default'}
        size="sm"
        className="h-8 w-full text-xs"
        onClick={() => setAnonymized((prev) => !prev)}
      >
        {anonymized ? 'Restaurar exemplo da demo' : 'Simular anonimização (Art. 18 LGPD)'}
      </Button>

      <p className="text-[11px] text-muted">
        Toda alteração de status, exportação CSV/JSON e anonimização fica registrada na aba <strong className="text-ink">Auditoria</strong>.
      </p>
    </div>
  );
}

export function SecurityTipsDemo() {
  return (
    <div className="space-y-2.5 rounded-xl border border-line bg-surface-muted/40 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-ink">Atalhos úteis no topo do painel</p>
        <DemoBadge />
      </div>
      <ul className="space-y-2 text-xs text-ink">
        <li className="flex items-start gap-2 rounded-lg border border-line bg-surface p-2.5">
          <KeyRound className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
          <div>
            <p className="font-semibold">Alterar senha</p>
            <p className="text-[11px] text-muted">Atualize sua senha forte sempre que precisar no menu superior.</p>
          </div>
        </li>
        <li className="flex items-start gap-2 rounded-lg border border-line bg-surface p-2.5">
          <Bell className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
          <div>
            <p className="font-semibold">Reabrir este Tour Demo</p>
            <p className="text-[11px] text-muted">Clique em &ldquo;Tour&rdquo; no topo a qualquer momento para rever como fazer cada ação.</p>
          </div>
        </li>
      </ul>
    </div>
  );
}
