import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, CheckCircle2, Compass, X } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api-client';
import type { Me } from '@/types/api';

interface TourStep {
  title: string;
  description: string;
  tip?: string;
}

function stepsForProfile(me: Me): TourStep[] {
  const orgNames = [...(me.orgaos_administrados ?? []), ...me.orgs]
    .map((org) => org.nome)
    .filter((name, index, arr) => arr.indexOf(name) === index);
  const orgLabel = orgNames.length ? orgNames.join(', ') : 'seu órgão';

  if (me.role === 'admin') {
    return [
      {
        title: 'Bem-vindo ao Painel Master',
        description: 'Aqui você acompanha os indicadores globais de órgãos, fila de solicitações, saúde do banco SQLite e fila de e-mails de conclusão.',
      },
      {
        title: 'Órgãos e formulários',
        description: 'Na aba Órgãos, você cria novos órgãos, gerencia unidades, tipos de profissional e personaliza o formulário publicado de cada órgão.',
      },
      {
        title: 'Usuários e primeiro acesso',
        description: 'Na aba Usuários, crie contas informando o CPF (a senha temporária são os 6 primeiros dígitos) e escolha o Tipo de perfil separado.',
      },
      {
        title: 'Fila global e Auditoria (LGPD)',
        description: 'Acompanhe todas as solicitações, exporte CSV/JSON, anonimize dados (Art. 18) e consulte toda a trilha na aba Auditoria.',
      },
    ];
  }

  if (me.perfil === 'admin_orgao') {
    return [
      {
        title: 'Bem-vindo ao Painel de Administração',
        description: `Você administra o acesso de ${orgLabel}. No Início, acompanhe os indicadores de unidades, profissões e solicitações pendentes.`,
      },
      {
        title: 'Unidades e Tipos de profissional',
        description: 'Mantenha atualizadas as unidades/equipamentos e profissões disponíveis no formulário público do seu órgão.',
      },
      {
        title: 'Fila de solicitações e exportação',
        description: 'Em Solicitações, filtre por status, tipo ou período, adicione observações internas, atualize status e exporte relatórios CSV/JSON.',
      },
      {
        title: 'Segurança da sua conta',
        description: 'Você pode alterar sua senha quando quiser usando o botão "Alterar senha" no menu superior.',
      },
    ];
  }

  if (me.role === 'gestor') {
    return [
      {
        title: 'Bem-vindo ao Painel do Gestor',
        description: `Aqui você acompanha e conclui as solicitações de acesso de ${orgLabel}.`,
      },
      {
        title: 'Filtros e exportação rápida',
        description: 'Use a busca por protocolo, nome ou e-mail, filtre por status ou período (De/Até) e exporte a fila em CSV ou JSON.',
      },
      {
        title: 'Detalhes, histórico e conclusão',
        description: 'Clique em "Ver detalhes" para copiar os dados do profissional, ver o histórico de alterações e marcar como feita ou cancelar.',
      },
      {
        title: 'Segurança da sua conta',
        description: 'Sempre que precisar, use o botão "Alterar senha" no menu superior para atualizar sua senha.',
      },
    ];
  }

  return [
    {
      title: 'Bem-vindo ao Cadastro Prontuário Social',
      description: 'Use "Nova solicitação" para pedir criação ou alteração de conta e "Minhas solicitações" para acompanhar seus protocolos.',
    },
  ];
}

export function GuidedTourDialog({
  me,
  token,
  open,
  onClose,
}: {
  me: Me;
  token: string | null;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [stage, setStage] = useState<'invite' | 'tour'>('invite');
  const [stepIndex, setStepIndex] = useState(0);
  const steps = stepsForProfile(me);

  if (!open) return null;

  async function finishTour() {
    onClose();
    setStage('invite');
    setStepIndex(0);
    if (token && me.onboarding_completed === false) {
      try {
        await apiFetch<void>('/me/onboarding', { token, method: 'POST' });
        await queryClient.invalidateQueries({ queryKey: ['me'] });
      } catch {
        // não bloqueia o usuário se falhar em segundo plano
      }
    }
  }

  const currentStep = steps[stepIndex];
  const isLast = stepIndex >= steps.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-titulo"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-lg space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
              <Compass className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="tour-titulo" className="text-lg font-bold text-brand">
                {stage === 'invite' ? 'Bem-vindo ao painel!' : currentStep.title}
              </h2>
              {stage === 'tour' && (
                <p className="text-xs text-muted">
                  Passo {stepIndex + 1} de {steps.length}
                </p>
              )}
            </div>
          </div>
          <Button variant="ghost" size="sm" aria-label="Fechar tour" onClick={() => void finishTour()}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        {stage === 'invite' ? (
          <>
            <p className="text-sm leading-relaxed text-muted">
              Como este é o seu primeiro acesso, preparamos um tour rápido ({steps.length} passos) mostrando as principais ações disponíveis para o seu perfil.
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => void finishTour()}>
                Pular por agora
              </Button>
              <Button type="button" onClick={() => setStage('tour')}>
                Iniciar tour
                <ArrowRight className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm leading-relaxed text-ink">{currentStep.description}</p>
            <div className="flex gap-1.5 pt-1" aria-hidden="true">
              {steps.map((step, index) => (
                <span
                  key={step.title}
                  className={`h-1.5 flex-1 rounded-full ${index <= stepIndex ? 'bg-brand' : 'bg-surface-muted'}`}
                />
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={stepIndex === 0}
                onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                Anterior
              </Button>
              {isLast ? (
                <Button type="button" onClick={() => void finishTour()}>
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                  Concluir tour
                </Button>
              ) : (
                <Button type="button" onClick={() => setStepIndex((prev) => prev + 1)}>
                  Próximo
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
