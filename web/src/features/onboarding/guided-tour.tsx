import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, CheckCircle2, Compass, ExternalLink, Play, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import {
  AuditLgpdDemo,
  CatalogDemo,
  FormBuilderDemo,
  OverviewDemo,
  QueueFilterExportDemo,
  RequestWorkflowDemo,
  SecurityTipsDemo,
  UserCreationDemo,
} from '@/features/onboarding/tour-demos';
import { apiFetch } from '@/lib/api-client';
import type { Me } from '@/types/api';

type TourRoute =
  | '/'
  | '/admin'
  | '/admin/painel'
  | '/admin/usuarios'
  | '/admin/solicitacoes'
  | '/admin/auditoria'
  | '/gestor'
  | '/gestor/solicitacoes'
  | '/minhas-solicitacoes'
  | '/cadastro';

interface TourStep {
  id: string;
  shortLabel: string;
  title: string;
  summary: string;
  howTo: string[];
  actionLabel?: string;
  actionTo?: TourRoute;
  demo: ReactNode;
}

function stepsForProfile(me: Me): TourStep[] {
  const orgNames = [...(me.orgaos_administrados ?? []), ...me.orgs]
    .map((org) => org.nome)
    .filter((name, index, arr) => arr.indexOf(name) === index);
  const orgLabel = orgNames.length ? orgNames.join(', ') : 'seu órgão';

  if (me.role === 'admin') {
    return [
      {
        id: 'master-overview',
        shortLabel: 'Início',
        title: 'Painel Master e saúde do sistema',
        summary: 'Acompanhe os números globais de órgãos, solicitações, banco de dados SQLite e fila de e-mails em um só lugar.',
        howTo: [
          'Use os cartões de resumo para identificar rapidamente gargalos na fila.',
          'Verifique o cartão de saúde do sistema (SQLite e e-mails) no Início.',
          'Use os atalhos diretos para cadastrar órgãos, usuários ou abrir a fila global.',
        ],
        actionLabel: 'Ir para Início',
        actionTo: '/',
        demo: <OverviewDemo orgLabel="todos os órgãos" mode="master" />,
      },
      {
        id: 'master-orgs',
        shortLabel: 'Órgãos',
        title: 'Órgãos, catálogos e formulários',
        summary: 'Cadastre novos órgãos e personalize as unidades, tipos de profissional e perguntas do formulário público.',
        howTo: [
          'Acesse "Órgãos" no menu superior para criar ou filtrar órgãos.',
          'Clique em Unidades ou Tipos de profissional para atualizar as opções do formulário.',
          'Abra "Formulário" para ativar campos extras e publicar uma nova versão.',
        ],
        actionLabel: 'Abrir Órgãos',
        actionTo: '/admin',
        demo: <CatalogDemo />,
      },
      {
        id: 'master-users',
        shortLabel: 'Usuários',
        title: 'Usuários, CPF e e-mail de boas-vindas',
        summary: 'Crie contas escolhendo o Tipo de perfil separado e informando o CPF para gerar a senha temporária automática.',
        howTo: [
          'Em "Usuários", informe nome, e-mail, CPF e escolha o Tipo de perfil.',
          'Para Administrador de órgão ou Gestor local, selecione o órgão vinculado.',
          'O sistema envia e-mail de boas-vindas e exige troca para senha forte no 1º login.',
        ],
        actionLabel: 'Abrir Usuários',
        actionTo: '/admin/usuarios',
        demo: <UserCreationDemo />,
      },
      {
        id: 'master-queue',
        shortLabel: 'Fila',
        title: 'Fila global, observações e exportação',
        summary: 'Pesquise solicitações de qualquer órgão, acompanhe o histórico e exporte relatórios em CSV ou JSON.',
        howTo: [
          'Combine busca por protocolo/nome, filtro de órgão, status e período (De/Até).',
          'Clique em "Ver detalhes" para copiar dados ou registrar observações internas.',
          'Exporte o recorte filtrado em CSV ou JSON quando precisar de relatório.',
        ],
        actionLabel: 'Abrir Solicitações',
        actionTo: '/admin/solicitacoes',
        demo: <QueueFilterExportDemo />,
      },
      {
        id: 'master-audit',
        shortLabel: 'Auditoria',
        title: 'Auditoria e controles LGPD',
        summary: 'Monitore toda a trilha de alterações, logs de exportação e execute anonimização quando solicitado pelo titular.',
        howTo: [
          'Abra "Auditoria" para consultar histórico de solicitações e quem exportou dados.',
          'Nos detalhes de uma solicitação, use a anonimização LGPD (Art. 18) quando necessário.',
        ],
        actionLabel: 'Abrir Auditoria',
        actionTo: '/admin/auditoria',
        demo: <AuditLgpdDemo />,
      },
    ];
  }

  if (me.perfil === 'admin_orgao') {
    return [
      {
        id: 'orgadmin-overview',
        shortLabel: 'Início',
        title: 'Painel de Administração do seu órgão',
        summary: `No Início você acompanha os indicadores de ${orgLabel}: unidades ativas, profissões e andamento das solicitações.`,
        howTo: [
          'Confira quantas solicitações estão pendentes ou em andamento.',
          'Use os atalhos de configuração para abrir Unidades, Profissões ou Formulário.',
          'Se administrar mais de um órgão, troque o órgão no seletor do topo da página.',
        ],
        actionLabel: 'Ir para o Painel',
        actionTo: '/admin/painel',
        demo: <OverviewDemo orgLabel={orgLabel} mode="admin_orgao" />,
      },
      {
        id: 'orgadmin-catalog',
        shortLabel: 'Unidades',
        title: 'Gerenciar Unidades e Profissões',
        summary: 'Mantenha atualizada a lista de equipamentos/unidades e profissões exibida para quem preenche o formulário público.',
        howTo: [
          'Acesse o órgão administrado e entre em "Unidades" ou "Tipos de profissional".',
          'Digite o nome do novo item e clique em adicionar para publicar imediatamente.',
          'Desative itens antigos sem perder o histórico de solicitações anteriores.',
        ],
        actionLabel: 'Abrir órgão administrado',
        actionTo: '/admin',
        demo: <CatalogDemo />,
      },
      {
        id: 'orgadmin-form',
        shortLabel: 'Formulário',
        title: 'Personalizar o formulário do órgão',
        summary: 'Ajuste quais campos são obrigatórios e adicione perguntas extras específicas da rotina do seu órgão.',
        howTo: [
          'Dentro do órgão, abra a seção "Formulário".',
          'Ative ou desative campos e crie perguntas extras conforme a necessidade.',
          'Salve e publique para que o novo formulário passe a valer no link público.',
        ],
        actionLabel: 'Ir para órgãos',
        actionTo: '/admin',
        demo: <FormBuilderDemo />,
      },
      {
        id: 'orgadmin-queue',
        shortLabel: 'Fila e relatórios',
        title: 'Filtrar fila, concluir e exportar CSV/JSON',
        summary: 'Filtre rapidamente as solicitações do seu órgão por status, busca ou período e gere planilhas em 1 clique.',
        howTo: [
          'Em "Solicitações", filtre por Pendentes, Em andamento, Concluídas ou período.',
          'Abra "Ver detalhes" para copiar dados, registrar observações e marcar como Feita.',
          'Clique em CSV ou JSON para baixar exatamente os registros filtrados.',
        ],
        actionLabel: 'Abrir Solicitações',
        actionTo: '/admin/solicitacoes',
        demo: <RequestWorkflowDemo />,
      },
      {
        id: 'orgadmin-security',
        shortLabel: 'Sua conta',
        title: 'Segurança e acesso rápido ao Tour',
        summary: 'Você pode atualizar sua senha ou rever esta demonstração interativa sempre que precisar.',
        howTo: [
          'Clique em "Alterar senha" no menu superior para definir uma nova senha forte.',
          'Clique em "Tour" no topo sempre que quiser revisar como usar alguma ferramenta.',
        ],
        actionLabel: 'Começar a usar',
        actionTo: '/admin/painel',
        demo: <SecurityTipsDemo />,
      },
    ];
  }

  if (me.role === 'gestor') {
    return [
      {
        id: 'gestor-overview',
        shortLabel: 'Início',
        title: 'Visão geral das solicitações do órgão',
        summary: `Aqui você acompanha os pedidos de criação e alteração de acesso do Prontuário Social em ${orgLabel}.`,
        howTo: [
          'Veja nos cartões quantos pedidos aguardam ação ("Pendentes") ou estão "Em andamento".',
          'Alterne entre "Cadastro" e "Alteração" pelo seletor de tipo de solicitação.',
          'Use "Meus órgãos" no menu para consultar os órgãos vinculados ao seu perfil.',
        ],
        actionLabel: 'Ir para Solicitações',
        actionTo: '/gestor/solicitacoes',
        demo: <OverviewDemo orgLabel={orgLabel} mode="gestor" />,
      },
      {
        id: 'gestor-filter',
        shortLabel: 'Filtrar e exportar',
        title: 'Como buscar, filtrar e exportar a fila',
        summary: 'Encontre qualquer profissional em segundos e baixe relatórios em CSV ou JSON com o recorte atual.',
        howTo: [
          'Digite protocolo, nome, e-mail ou unidade no campo de busca.',
          'Clique nos botões de status (Pendentes, Em andamento, Concluídas) ou filtre por período (De/Até).',
          'Use os botões CSV ou JSON para baixar a lista filtrada.',
        ],
        actionLabel: 'Abrir fila de solicitações',
        actionTo: '/gestor/solicitacoes',
        demo: <QueueFilterExportDemo />,
      },
      {
        id: 'gestor-workflow',
        shortLabel: 'Atender pedido',
        title: 'Copiar dados, anotar observação e concluir',
        summary: 'Veja na prática como atender um pedido: copie os dados, registre uma observação interna e conclua o atendimento.',
        howTo: [
          'Clique em "Ver detalhes" na linha da solicitação.',
          'Use os botões de cópia rápida para levar nome, e-mail e CPF ao Prontuário Social.',
          'Salve uma observação interna (se precisar) e mude o status para "Feita" — o solicitante é avisado por e-mail automaticamente.',
        ],
        actionLabel: 'Ir para a fila agora',
        actionTo: '/gestor/solicitacoes',
        demo: <RequestWorkflowDemo />,
      },
      {
        id: 'gestor-security',
        shortLabel: 'Sua conta',
        title: 'Alterar senha e reabrir esta demo',
        summary: 'Mantenha sua conta segura e consulte esta demonstração interativa sempre que tiver dúvidas.',
        howTo: [
          'Use "Alterar senha" no menu superior quando quiser trocar sua senha.',
          'Clique em "Tour" no topo a qualquer momento para abrir novamente esta demo.',
        ],
        actionLabel: 'Começar a usar',
        actionTo: '/gestor/solicitacoes',
        demo: <SecurityTipsDemo />,
      },
    ];
  }

  return [
    {
      id: 'requester-overview',
      shortLabel: 'Início',
      title: 'Enviar e acompanhar solicitações',
      summary: 'Use "Nova solicitação" para pedir criação ou alteração de conta e "Minhas solicitações" para acompanhar seus protocolos.',
      howTo: [
        'Clique em "Nova solicitação" para preencher o formulário do seu órgão.',
        'Guarde o número de protocolo exibido ao final do envio.',
        'Acompanhe o andamento em "Minhas solicitações" — você também recebe e-mail quando concluir.',
      ],
      actionLabel: 'Ver minhas solicitações',
      actionTo: '/minhas-solicitacoes',
      demo: <SecurityTipsDemo />,
    },
  ];
}

export function GuidedTourDialog({
  me,
  token,
  open,
  startDirectly = false,
  onClose,
}: {
  me: Me;
  token: string | null;
  open: boolean;
  startDirectly?: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [stageOverride, setStageOverride] = useState<'invite' | 'tour' | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const steps = stepsForProfile(me);

  if (!open) return null;

  const stage = stageOverride ?? (startDirectly ? 'tour' : 'invite');
  const safeIndex = Math.min(stepIndex, steps.length - 1);
  const currentStep = steps[safeIndex];
  const isLast = safeIndex >= steps.length - 1;

  async function finishTour(destination?: TourRoute) {
    onClose();
    setStageOverride(null);
    setStepIndex(0);
    if (destination) {
      void navigate({ to: destination });
    }
    if (token && me.onboarding_completed === false) {
      try {
        await apiFetch<void>('/me/onboarding', { token, method: 'POST' });
        await queryClient.invalidateQueries({ queryKey: ['me'] });
      } catch {
        // não bloqueia o usuário se falhar em segundo plano
      }
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-titulo"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/55 p-3 sm:p-5"
    >
      <div className="my-auto w-full max-w-3xl space-y-4 rounded-2xl border border-line bg-surface p-4 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
              <Compass className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="tour-titulo" className="text-lg font-bold text-brand sm:text-xl">
                {stage === 'invite' ? 'Tour interativo do painel' : currentStep.title}
              </h2>
              <p className="text-xs text-muted">
                {stage === 'invite'
                  ? 'Demonstração prática com dados fictícios — nada altera registros reais'
                  : `Cena ${safeIndex + 1} de ${steps.length} · teste os botões da demo à vontade`}
              </p>
            </div>
          </div>
          <Button variant="ghost" size="sm" aria-label="Fechar tour" onClick={() => void finishTour()}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        {stage === 'invite' ? (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-ink">
              Preparamos uma <strong>demonstração interativa ({steps.length} cenas)</strong> personalizada para o seu perfil. Você pode clicar, filtrar e simular ações na hora para aprender como o painel funciona sem risco de alterar dados reais.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {steps.map((step, index) => (
                <div key={step.id} className="rounded-lg border border-line bg-surface-muted/40 p-3">
                  <p className="text-xs font-semibold text-brand">
                    {index + 1}. {step.title}
                  </p>
                  <p className="mt-1 text-xs text-muted">{step.summary}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => void finishTour()}>
                Pular por agora
              </Button>
              <Button type="button" onClick={() => setStageOverride('tour')}>
                <Play className="size-4" aria-hidden="true" />
                Iniciar demo interativa
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5 border-b border-line pb-3" role="tablist" aria-label="Cenas da demonstração">
              {steps.map((step, index) => (
                <button
                  key={step.id}
                  type="button"
                  role="tab"
                  aria-selected={index === safeIndex}
                  onClick={() => setStepIndex(index)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    index === safeIndex
                      ? 'bg-brand text-white'
                      : index < safeIndex
                        ? 'bg-brand-soft text-brand hover:opacity-85'
                        : 'bg-surface-muted text-muted hover:text-ink'
                  }`}
                >
                  {index + 1}. {step.shortLabel}
                </button>
              ))}
            </div>

            <div className="grid gap-4 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-5">
                <div className="space-y-1">
                  <p className="text-xs font-semibold tracking-wide text-brand uppercase">O que dá para fazer</p>
                  <p className="text-sm leading-relaxed text-ink">{currentStep.summary}</p>
                </div>

                <div className="space-y-1.5 rounded-xl border border-line bg-surface-muted/30 p-3">
                  <p className="text-xs font-semibold tracking-wide text-muted uppercase">Como fazer</p>
                  <ol className="space-y-1.5 text-xs leading-relaxed text-ink">
                    {currentStep.howTo.map((instruction, idx) => (
                      <li key={instruction} className="flex items-start gap-2">
                        <span className="grid size-4 shrink-0 place-items-center rounded-full bg-brand-soft text-[10px] font-bold text-brand">
                          {idx + 1}
                        </span>
                        <span>{instruction}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                {currentStep.actionTo && currentStep.actionLabel && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => void finishTour(currentStep.actionTo)}
                  >
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                    {currentStep.actionLabel}
                  </Button>
                )}
              </div>

              <div className="lg:col-span-7">{currentStep.demo}</div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={safeIndex === 0}
                onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                Anterior
              </Button>
              <div className="flex items-center gap-2">
                {isLast ? (
                  <Button type="button" onClick={() => void finishTour()}>
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    Concluir demo
                  </Button>
                ) : (
                  <Button type="button" onClick={() => setStepIndex((prev) => prev + 1)}>
                    Próxima cena
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
