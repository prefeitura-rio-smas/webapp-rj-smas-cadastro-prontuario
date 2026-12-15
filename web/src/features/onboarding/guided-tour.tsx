import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { administeredOrgsLabel } from '@/components/profile-navigation';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import {
  AuditLgpdDemo,
  CatalogDemo,
  FormBuilderDemo,
  OverviewDemo,
  QueueFilterExportDemo,
  RequestWorkflowDemo,
  UserCreationDemo,
} from '@/features/onboarding/tour-demos';
import { apiFetch } from '@/lib/api-client';
import type { Me } from '@/types/api';

type TourRoute = '/' | '/admin' | '/admin/painel' | '/admin/usuarios' | '/admin/solicitacoes'
  | '/admin/auditoria' | '/gestor/solicitacoes' | '/minhas-solicitacoes';

interface TourStep {
  title: string;
  instruction: string;
  practice?: ReactNode;
  destination: { to: TourRoute; label: string };
}

function stepsForProfile(me: Me): TourStep[] {
  const requests = me.role === 'gestor' && me.perfil !== 'admin_orgao'
    ? '/gestor/solicitacoes' : '/admin/solicitacoes';
  const requestsPage = { to: requests, label: 'Solicitações' } as const;
  const filterRequests: TourStep = {
    title: 'Filtrar e exportar solicitações',
    instruction: 'Em Solicitações, combine a busca com os filtros de status e período. Exporte em CSV ou JSON para baixar a lista filtrada.',
    practice: <QueueFilterExportDemo />,
    destination: requestsPage,
  };
  const handleRequest: TourStep = {
    title: 'Atender uma solicitação',
    instruction: 'Em Solicitações, abra Ver detalhes para copiar os dados e salvar uma observação interna. Depois de atender o pedido, use Marcar como feita.',
    practice: <RequestWorkflowDemo />,
    destination: requestsPage,
  };
  const orgLabel = administeredOrgsLabel(me.orgaos_administrados);

  if (me.role === 'admin') {
    return [
      {
        title: 'Acompanhar o painel Master',
        instruction: 'Em Início, confira o volume de solicitações, a saúde do sistema e a fila de e-mails dos órgãos.',
        practice: <OverviewDemo mode="master" />,
        destination: { to: '/', label: 'Início' },
      },
      {
        title: 'Gerenciar órgãos e catálogos',
        instruction: 'Em Órgãos, cadastre ou escolha um órgão. Abra Unidades ou Tipos de profissional para atualizar as opções do formulário público.',
        practice: <CatalogDemo />,
        destination: { to: '/admin', label: 'Órgãos' },
      },
      {
        title: 'Publicar um formulário',
        instruction: 'Em Órgãos, abra Formulário no órgão escolhido. Ajuste os campos, confira a prévia e escolha Publicar formulário.',
        practice: <FormBuilderDemo />,
        destination: { to: '/admin', label: 'Órgãos' },
      },
      {
        title: 'Criar uma conta de acesso',
        instruction: 'Em Usuários, informe o e-mail institucional e escolha o perfil. Vincule um órgão ao criar uma conta de gestor local ou administrador de órgão.',
        practice: <UserCreationDemo />,
        destination: { to: '/admin/usuarios', label: 'Usuários' },
      },
      {
        ...filterRequests,
        instruction: 'Em Solicitações, filtre por órgão, status ou período e exporte a lista em CSV ou JSON. Use Ver detalhes para consultar o histórico e registrar observações.',
      },
      {
        title: 'Consultar a auditoria',
        instruction: 'Em Auditoria, consulte o histórico de alterações e exportações. A opção Anonimizar dados (LGPD) fica nos detalhes da solicitação.',
        practice: <AuditLgpdDemo />,
        destination: { to: '/admin/auditoria', label: 'Auditoria' },
      },
    ];
  }

  if (me.perfil === 'admin_orgao') {
    return [
      {
        title: 'Acompanhar o painel do órgão',
        instruction: 'Em Início, consulte as solicitações e os catálogos do órgão. Se administrar mais de um órgão, escolha qual consultar no seletor.',
        practice: <OverviewDemo mode="admin_orgao" />,
        destination: { to: '/admin/painel', label: 'Início' },
      },
      {
        title: 'Gerenciar unidades e profissões',
        instruction: `Em ${orgLabel}, escolha Administrar órgão. Abra Unidades ou Tipos de profissional para adicionar ou desativar opções do formulário.`,
        practice: <CatalogDemo />,
        destination: { to: '/admin', label: orgLabel },
      },
      {
        title: 'Publicar um formulário',
        instruction: `Em ${orgLabel}, escolha Administrar órgão e abra Formulário. Ajuste os campos, confira a prévia e escolha Publicar formulário.`,
        practice: <FormBuilderDemo />,
        destination: { to: '/admin', label: orgLabel },
      },
      filterRequests,
      handleRequest,
    ];
  }

  if (me.role === 'gestor') {
    return [
      {
        title: 'Encontrar pedidos do seu órgão',
        instruction: 'Em Solicitações, escolha Cadastro ou Alteração e consulte os totais por status. Abra Meus órgãos para ver os órgãos vinculados à sua conta.',
        practice: <OverviewDemo mode="gestor" />,
        destination: requestsPage,
      },
      filterRequests,
      handleRequest,
    ];
  }

  return [
    {
      title: 'Enviar e acompanhar solicitações',
      instruction: 'Use Nova solicitação para pedir criação ou alteração de acesso ao Prontuário Social. Guarde o protocolo e acompanhe o pedido em Minhas solicitações.',
      destination: { to: '/minhas-solicitacoes', label: 'Minhas solicitações' },
    },
  ];
}

export function GuidedTourDialog({ me, token, showInvite, onClose }: {
  me: Me;
  token: string | null;
  showInvite: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [started, setStarted] = useState(!showInvite);
  const [stepIndex, setStepIndex] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const stepTitleRef = useRef<HTMLHeadingElement>(null);
  const focusStep = useRef(false);
  const steps = stepsForProfile(me);
  const currentIndex = Math.min(stepIndex, steps.length - 1);
  const step = steps[currentIndex];
  const isLast = currentIndex === steps.length - 1;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    (stepTitleRef.current ?? titleRef.current)?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
    if (started && focusStep.current) {
      stepTitleRef.current?.focus({ preventScroll: true });
      focusStep.current = false;
    }
  }, [started, currentIndex]);

  async function finishTour(destination?: TourRoute) {
    dialogRef.current?.close();
    onClose();
    if (destination) void navigate({ to: destination });
    if (token && me.onboarding_completed === false) {
      try {
        await apiFetch<void>('/me/onboarding', { token, method: 'POST' });
        await queryClient.invalidateQueries({ queryKey: ['me'] });
      } catch {
        // O painel continua disponível se o registro da conclusão falhar.
      }
    }
  }

  function moveToStep(index: number) {
    focusStep.current = true;
    setStepIndex(index);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="tour-titulo"
      onCancel={(event) => {
        event.preventDefault();
        void finishTour();
      }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-xl overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-2xl backdrop:bg-black/55 open:flex open:flex-col sm:max-h-[calc(100dvh-3rem)]"
    >
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-2.5 sm:px-6 sm:py-3">
        <h2 id="tour-titulo" ref={titleRef} tabIndex={-1} className="text-lg font-semibold text-brand outline-none">
          Tour do painel
        </h2>
        <Button variant="ghost" size="sm" aria-label="Fechar tour" className="w-10 shrink-0 px-0" onClick={() => void finishTour()}>
          <X className="size-5" aria-hidden="true" />
        </Button>
      </header>

      <div ref={contentRef} className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
        {started ? (
          <>
            {steps.length > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-1.5 pb-1">
                  <p className="text-sm font-medium text-muted">Etapa {currentIndex + 1} de {steps.length}</p>
                  <div aria-hidden="true" className="flex gap-1">
                    {steps.map(({ title }, index) => (
                      <span key={title} className={`h-1 w-3 rounded-full ${index <= currentIndex ? 'bg-brand' : 'bg-line'}`} />
                    ))}
                  </div>
                </div>
                <Select aria-label="Ir para etapa" className="w-40 max-w-full text-base sm:text-sm"
                  value="" onChange={(event) => setStepIndex(Number(event.target.value))}>
                  <option value="" disabled>Ir para etapa</option>
                  {steps.map(({ title }, index) => (
                    <option key={title} value={index} disabled={index === currentIndex}>{index + 1}. {title}</option>
                  ))}
                </Select>
              </div>
            )}
            <div className="space-y-1.5">
              <h3 ref={stepTitleRef} tabIndex={-1} className="text-xl font-semibold text-ink outline-none sm:text-2xl">{step.title}</h3>
              <p className="text-sm leading-relaxed text-muted">{step.instruction}</p>
            </div>
            {step.practice && (
              <section key={step.title} aria-labelledby="tour-pratica" className="space-y-3 rounded-xl border border-line bg-surface-muted/50 p-3 sm:p-4">
                <h4 id="tour-pratica" className="text-sm font-semibold text-brand">Pratique com dados fictícios</h4>
                {step.practice}
              </section>
            )}
            <Button variant="ghost" size="sm" className="h-auto whitespace-normal px-0 text-left text-brand underline underline-offset-4" onClick={() => void finishTour(step.destination.to)}>
              Sair do tour e abrir {step.destination.label}
            </Button>
          </>
        ) : (
          <div className="space-y-2 text-sm leading-relaxed text-muted">
            <p>Conheça as tarefas disponíveis para seu perfil, uma etapa por vez.</p>
            <p>Você pode voltar a este guia pelo botão <strong className="text-ink">Tour</strong> no menu do painel.</p>
          </div>
        )}
      </div>

      <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-4 py-3 sm:px-6">
        {started ? (
          <>
            {currentIndex > 0 && (
              <Button variant="outline" className="group" onClick={() => moveToStep(currentIndex - 1)}>
                <ArrowLeft className="size-4 transition-transform duration-150 group-hover:-translate-x-0.5" aria-hidden="true" />
                Voltar
              </Button>
            )}
            {isLast ? (
              <Button className="ml-auto" onClick={() => void finishTour()}>Concluir tour</Button>
            ) : (
              <Button className="ml-auto" onClick={() => moveToStep(currentIndex + 1)}>
                Próxima etapa
                <ArrowRight className="size-4" aria-hidden="true" />
              </Button>
            )}
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={() => void finishTour()}>Agora não</Button>
            <Button onClick={() => {
              focusStep.current = true;
              setStarted(true);
            }}>Iniciar tour</Button>
          </>
        )}
      </footer>
    </dialog>
  );
}
