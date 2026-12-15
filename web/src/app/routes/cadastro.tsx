import { useQuery } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { useForm, type FieldErrors } from 'react-hook-form';
import { z } from 'zod';

import { PageHeading } from '@/components/page-heading';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useOrgs, useProfessionalTypes, useUnits } from '@/features/catalog/api/queries';
import { useAuth } from '@/features/auth/auth-provider';
import { CadastroGate } from '@/features/auth/cadastro-gate';
import { useCreateRequest } from '@/features/requests/api/queries';
import { accountTypes, smasFields, type Answer, type PublishedForm } from '@/features/forms/model';
import { QuestionInput } from '@/features/forms/question-input';
import { ApiError, apiFetch } from '@/lib/api-client';
import { formatBirthDateInput, parseBirthDate } from '@/features/requests/birth-date';
import { isValidEmail, isValidNationalPhone, phoneDigits } from '@/features/requests/contact';
import { cpfDigits, isValidCpf } from '@/features/requests/cpf';
import type { RequestCreate } from '@/types/api';

const schema = z.object({
  org_id: z.coerce.number().int().positive('Selecione o órgão.'),
  unit_id: z.coerce.number().int().positive('Selecione a unidade.'),
  professional_type_id: z.coerce.number().int().positive('Selecione o tipo de profissional.'),
  tipo_conta: z.string().trim().min(1, 'Selecione o tipo de conta.'),
  tipo_solicitacao: z.enum(['Cadastro', 'Alteração']),
  nome_completo: z.string().trim().min(3, 'Informe o nome completo.'),
  nome_social: z.string().trim().optional(),
  email: z.string().trim().refine(isValidEmail, 'E-mail inválido.'),
  cpf: z.string().trim().refine((value) => !value || isValidCpf(value), 'CPF inválido.').optional(),
  telefone: z.string().refine((value) => !value || isValidNationalPhone(value), 'Telefone inválido. Informe DDD e número.'),
  data_nascimento: z.string().transform((value, context) => {
    if (!value) return undefined;
    const iso = parseBirthDate(value);
    if (iso) return iso;
    context.addIssue({ code: 'custom', message: 'Informe uma data válida em DD/MM/AAAA, a partir de 1900 e até hoje.' });
    return z.NEVER;
  }),
  declaracao_consentimento: z.boolean().refine((value) => value, 'É necessário aceitar a declaração.'),
});

type FormInput = z.input<typeof schema>;
type FormOutput = z.output<typeof schema>;

declare module '@tanstack/react-router' {
  interface HistoryState {
    submittedProtocol?: string;
  }
}

export const Route = createFileRoute('/cadastro')({
  component: CadastroPage,
});

function fieldState(id: string, message?: string, required?: boolean, hasHint?: boolean) {
  return {
    'aria-invalid': Boolean(message),
    'aria-required': required || undefined,
    'aria-describedby': message || hasHint ? `${id}-feedback` : undefined,
  };
}

function Field({ id, label, required, message, hint, liveFeedback, children }: {
  id: string;
  label: string;
  required?: boolean;
  message?: string;
  hint?: ReactNode;
  liveFeedback?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id}>{label}{required && ' *'}</Label>
      {children}
      {(hint || message || liveFeedback) && (
        <div id={`${id}-feedback`} aria-live={liveFeedback ? "polite" : undefined} className="min-h-5 space-y-1 text-sm text-muted">
          {hint}
          {message && <p className="font-medium text-error">{message}</p>}
        </div>
      )}
    </div>
  );
}

function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 rounded-xl border border-line bg-surface px-4 pb-4 shadow-sm sm:px-6 sm:pb-6">
      <legend className="mb-4 max-w-full rounded-lg bg-brand-soft px-3 py-1.5 wrap-anywhere text-base font-semibold text-brand">{title}</legend>
      <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">{children}</div>
    </fieldset>
  );
}

function CadastroPage() {
  return (
    <CadastroGate>
      <SolicitarForm />
    </CadastroGate>
  );
}

function SolicitarForm() {
  const { token, me, isGoogleConfigured, promptGoogle } = useAuth();
  const [extra, setExtra] = useState<Record<string, Answer>>({});
  const [detailsValidated, setDetailsValidated] = useState(false);
  const [authRequiredAlert, setAuthRequiredAlert] = useState(false);
  const [standard, setStandard] = useState<Record<string, string>>({});
  const navigate = useNavigate();
  const formElement = useRef<HTMLFormElement>(null);
  const orgs = useOrgs(token);
  const create = useCreateRequest(token);
  const canSubmitToAnyOrg = me?.pode_solicitar_para_qualquer_orgao ?? (me?.role !== 'gestor');
  const allowedOrgs = me && !canSubmitToAnyOrg ? [...me.orgs, ...(me.orgaos_administrados ?? [])] : null;
  const availableOrgs = (orgs.data ?? []).filter((org) =>
    !allowedOrgs || allowedOrgs.some((membership) => membership.id === org.id),
  );

  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(schema),
    shouldFocusError: false,
    defaultValues: {
      org_id: 0,
      unit_id: 0,
      professional_type_id: 0,
      tipo_conta: '',
      tipo_solicitacao: 'Cadastro',
      nome_completo: '',
      nome_social: '',
      email: '',
      cpf: '',
      telefone: '',
      data_nascimento: '',
      declaracao_consentimento: false,
    },
  });

  const selectedOrgId = Number(form.watch('org_id'));
  const orgId = availableOrgs.some((org) => org.id === selectedOrgId) ? selectedOrgId : null;
  const configuration = useQuery({
    queryKey: ['published-form', orgId, token],
    queryFn: () => apiFetch<PublishedForm>(`/orgs/${orgId}/form`, { token }),
    enabled: Boolean(orgId),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const published = configuration.data;
  const isSmas = published?.model === 'smas';
  const hiddenFields = published?.hidden_fields;
  const units = useUnits(token, orgId);
  const professionalTypes = useProfessionalTypes(token, orgId);
  const { errors, isSubmitting, touchedFields } = form.formState;
  const cpf = form.watch('cpf')?.trim();
  const email = form.watch('email')?.trim();
  const telefone = form.watch('telefone')?.trim();
  const birthDate = form.watch('data_nascimento');

  useEffect(() => {
    form.setValue('unit_id', 0);
    form.setValue('professional_type_id', 0);
    form.resetField('telefone');
    form.resetField('data_nascimento');
    setExtra({});
    setStandard({});
    setDetailsValidated(false);
  }, [orgId, form]);

  useEffect(() => {
    if (hiddenFields?.includes('cpf')) form.resetField('cpf');
  }, [form, hiddenFields]);

  const visibleSmasFields = isSmas ? smasFields.filter(({ key }) => !hiddenFields?.includes(key)) : [];
  const questions = published?.questions ?? [];
  const missingStandard = visibleSmasFields.filter(({ key, required }) =>
    required && key !== 'telefone' && key !== 'data_nascimento' && !standard[key]?.trim(),
  );
  const missingQuestions = questions.filter(({ id, required }) => {
    const value = extra[id];
    return required && (value == null || (typeof value !== 'number' && value.length === 0)
      || (typeof value === 'string' && !value.trim()));
  });

  function focusInvalidField(baseErrors: FieldErrors<FormInput>) {
    setDetailsValidated(true);
    const invalid = new Set(Object.keys(baseErrors));
    if (isSmas && !cpf && !hiddenFields?.includes('cpf')) {
      form.setError('cpf', { message: 'Informe o CPF.' });
      invalid.add('cpf');
    }
    if (isSmas && !telefone) {
      form.setError('telefone', { message: 'Informe o telefone.' });
      invalid.add('telefone');
    }
    if (isSmas && !birthDate) {
      form.setError('data_nascimento', { message: 'Informe a data de nascimento.' });
      invalid.add('data_nascimento');
    }
    missingStandard.forEach(({ key }) => invalid.add(key));
    missingQuestions.forEach(({ id }) => invalid.add(`question-${id}`));

    const controls = formElement.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      'input:enabled, select:enabled, textarea:enabled',
    );
    const target = Array.from(controls ?? []).find((control) => invalid.has(control.name) || invalid.has(control.id));
    if (target) requestAnimationFrame(() => target.focus());
    return invalid.size > 0;
  }

  function registerFormattedField(
    name: 'cpf' | 'telefone' | 'data_nascimento',
    format: (value: string) => string,
    maxLength: number,
  ) {
    const field = form.register(name, { onBlur: () => void form.trigger(name) });
    return {
      ...field,
      onChange: async (event: ChangeEvent<HTMLInputElement>) => {
        const input = event.target;
        const formatted = format(input.value);
        if (input.value !== formatted) input.value = formatted;
        await field.onChange(event);
        if (touchedFields[name] || errors[name] || formatted.length > maxLength) void form.trigger(name);
      },
    };
  }

  function clearForm() {
    form.reset();
    setExtra({});
    setStandard({});
    setDetailsValidated(false);
    create.reset();
    form.setFocus('org_id');
  }

  const onSubmit = form.handleSubmit(async (values) => {
    if (!published || values.org_id !== orgId) return;
    if (focusInvalidField({})) return;
    if (!token || !me) {
      setAuthRequiredAlert(true);
      document.getElementById('conta-solicitante')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (isGoogleConfigured) void promptGoogle();
      return;
    }
    setAuthRequiredAlert(false);

    const payload: RequestCreate = {
      ...Object.fromEntries(Object.entries(standard).filter(([field, value]) => value.trim() && !hiddenFields?.includes(field))),
      form_version_id: published.id ?? undefined,
      respostas_extras: extra,
      org_id: values.org_id,
      unit_id: values.unit_id,
      professional_type_id: values.professional_type_id,
      tipo_conta: values.tipo_conta,
      tipo_solicitacao: values.tipo_solicitacao,
      nome_completo: values.nome_completo,
      nome_social: hiddenFields?.includes('nome_social') ? undefined : values.nome_social || undefined,
      email: values.email,
      cpf: hiddenFields?.includes('cpf') ? undefined : values.cpf || undefined,
      data_nascimento: isSmas ? values.data_nascimento : undefined,
      telefone: isSmas ? values.telefone || undefined : undefined,
      declaracao_consentimento: values.declaracao_consentimento,
    };

    try {
      const request = await create.mutateAsync(payload);
      await navigate({ to: '/minhas-solicitacoes', state: { submittedProtocol: request.protocolo } });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        const { data: next } = await configuration.refetch();
        if (next) {
          setExtra(Object.fromEntries(next.questions.flatMap<[string, Answer]>((question) => {
            const previous = published.questions.find(({ id }) => id === question.id);
            const value = extra[question.id];
            if (previous?.type !== question.type || value === undefined) return [];
            if (Array.isArray(value)) return [[question.id, value.filter((option) => question.options.includes(option))]];
            if (question.options.length && (typeof value !== 'string' || !question.options.includes(value))) return [];
            return [[question.id, value]];
          })));
        }
      }
    }
  }, focusInvalidField);

  const catalogsFailed = orgs.isError || units.isError || professionalTypes.isError || configuration.isError;
  const catalogsLoading = orgs.isLoading || units.isLoading || professionalTypes.isLoading || configuration.isLoading;
  const typeOptions = published?.account_types ?? accountTypes;

  return (
    <div className="flex flex-col gap-5">
      <PageHeading
        title="Nova solicitação"
        description="Solicite o cadastro ou a alteração de uma conta de acesso ao Prontuário Carioca."
      />
      <section aria-label="Formulário de solicitação">
        <form ref={formElement} className="space-y-5" onSubmit={onSubmit} noValidate>
          <p className="text-sm text-muted">Os campos com * são obrigatórios.</p>
          <FormSection title="Órgão e vínculo">
            <div className="sm:col-span-2">
              <Field id="org_id" label={isSmas ? 'Secretaria' : 'Órgão'} required message={errors.org_id?.message}>
                <Select id="org_id" {...fieldState('org_id', errors.org_id?.message, true)}
                  {...form.register('org_id')} disabled={orgs.isLoading}>
                  <option value={0}>Selecione o órgão</option>
                  {availableOrgs.map((org) => <option key={org.id} value={org.id}>{org.nome}</option>)}
                </Select>
              </Field>
            </div>
            <Field id="unit_id" label={isSmas ? 'Equipamento de referência' : 'Unidade'} required message={errors.unit_id?.message}>
              <Select id="unit_id" {...fieldState('unit_id', errors.unit_id?.message, true)}
                {...form.register('unit_id')} disabled={!orgId || units.isLoading}>
                <option value={0}>{orgId ? 'Selecione a unidade' : 'Selecione o órgão primeiro'}</option>
                {(units.data ?? []).map((unit) => <option key={unit.id} value={unit.id}>{unit.nome}</option>)}
              </Select>
            </Field>
            <Field id="professional_type_id" label="Tipo de profissional (profissão)" required message={errors.professional_type_id?.message}>
              <Select id="professional_type_id" {...fieldState('professional_type_id', errors.professional_type_id?.message, true)}
                {...form.register('professional_type_id')} disabled={!orgId || professionalTypes.isLoading}>
                <option value={0}>{orgId ? 'Selecione a profissão' : 'Selecione o órgão primeiro'}</option>
                {(professionalTypes.data ?? []).map((type) => <option key={type.id} value={type.id}>{type.nome}</option>)}
              </Select>
            </Field>
          </FormSection>

          <FormSection title="Solicitação e conta">
            <Field id="tipo_solicitacao" label="Tipo de solicitação" required message={errors.tipo_solicitacao?.message}>
              <Select id="tipo_solicitacao" {...fieldState('tipo_solicitacao', errors.tipo_solicitacao?.message, true)}
                {...form.register('tipo_solicitacao')}>
                <option value="Cadastro">Cadastro</option>
                <option value="Alteração">Alteração</option>
              </Select>
            </Field>
            <Field id="tipo_conta" label="Tipo de conta" required message={errors.tipo_conta?.message}>
              <Select id="tipo_conta" {...fieldState('tipo_conta', errors.tipo_conta?.message, true)}
                {...form.register('tipo_conta')}>
                <option value="">Selecione o tipo de conta</option>
                {typeOptions.map((option) => <option key={option} value={option}>{option}</option>)}
              </Select>
            </Field>
          </FormSection>

          <FormSection title="Identificação e contato do profissional">
            <Field id="nome_completo" label="Nome completo" required message={errors.nome_completo?.message}>
              <Input id="nome_completo" autoComplete="name" {...fieldState('nome_completo', errors.nome_completo?.message, true)}
                {...form.register('nome_completo')} />
            </Field>
            {!hiddenFields?.includes('nome_social') && (
              <Field id="nome_social" label="Nome social (opcional)" message={errors.nome_social?.message}
                hint={isSmas && 'Nome pelo qual pessoas trans, travestis e não binárias preferem ser chamadas. Use este campo para nome social.'}>
                <Input id="nome_social" {...fieldState('nome_social', errors.nome_social?.message, false, isSmas)}
                  {...form.register('nome_social')} />
              </Field>
            )}
            {!hiddenFields?.includes('cpf') && (
              <Field id="cpf" liveFeedback label={isSmas ? 'CPF' : 'CPF (opcional)'} required={isSmas} message={errors.cpf?.message}
                hint={touchedFields.cpf && cpf && isValidCpf(cpf) && !errors.cpf ? 'Dígitos verificadores válidos.' : undefined}>
                <Input id="cpf" inputMode="numeric" autoComplete="off"
                  {...fieldState('cpf', errors.cpf?.message, isSmas, true)}
                  {...registerFormattedField('cpf', cpfDigits, 11)} />
              </Field>
            )}
            <Field id="email" liveFeedback label="E-mail profissional" required message={errors.email?.message}
              hint={touchedFields.email && email && isValidEmail(email) && !errors.email ? 'E-mail válido.' : undefined}>
              <Input id="email" type="email" autoComplete="email"
                {...fieldState('email', errors.email?.message, true, true)}
                {...form.register('email', { onBlur: () => void form.trigger('email') })} />
            </Field>
            {visibleSmasFields.map((field) => {
              const { key, label, required } = field;
              if (key === 'telefone') {
                const valid = Boolean(touchedFields.telefone && telefone && isValidNationalPhone(telefone) && !errors.telefone);
                return (
                  <Field key={key} id={key} label={label} required={required} liveFeedback message={errors.telefone?.message}
                    hint={valid ? 'Telefone válido.' : undefined}>
                    <Input id={key} type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="21999999999"
                      {...fieldState(key, errors.telefone?.message, required, true)}
                      {...registerFormattedField('telefone', phoneDigits, 11)} />
                  </Field>
                );
              }
              if (key === 'data_nascimento') {
                return (
                  <Field key={key} id={key} label={label} required={required} liveFeedback message={errors.data_nascimento?.message}>
                    <Input id={key} inputMode="numeric" autoComplete="bday" placeholder="DD/MM/AAAA"
                      {...fieldState(key, errors.data_nascimento?.message, required, true)}
                      {...registerFormattedField(key, formatBirthDateInput, 10)} />
                  </Field>
                );
              }
              const message = detailsValidated && missingStandard.includes(field) ? `Informe ${label.toLocaleLowerCase('pt-BR')}.` : undefined;
              const hint = 'description' in field ? field.description : undefined;
              const options = published?.choices[key];
              const props = {
                id: key,
                ...fieldState(key, message, required, Boolean(hint)),
                value: standard[key] ?? '',
                onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
                  setStandard({ ...standard, [key]: event.target.value }),
              };
              return (
                <Field key={key} id={key} label={label} required={required} hint={hint} message={message}>
                  {options ? (
                    <Select {...props}>
                      <option value="">Selecione</option>
                      {options.map((option) => <option key={option}>{option}</option>)}
                    </Select>
                  ) : <Input {...props} />}
                </Field>
              );
            })}
          </FormSection>

          {questions.length > 0 && (
            <FormSection title="Perguntas adicionais">
              {questions.map((question) => (
                <QuestionInput key={question.id} id={`question-${question.id}`} question={question}
                  error={detailsValidated && missingQuestions.includes(question) ? 'Preencha esta pergunta.' : undefined}
                  value={extra[question.id]} onChange={(value) => setExtra({ ...extra, [question.id]: value })} />
              ))}
            </FormSection>
          )}

          <FormSection title="Declaração de ciência">
            <div className="space-y-3 sm:col-span-2">
              {isSmas && (
                <p className="text-sm wrap-anywhere text-muted">
                  E-mail do solicitante: {me?.email ?? 'aguardando reconhecimento @prefeitura.rio'}
                </p>
              )}
              <label className="flex items-start gap-3 rounded-lg bg-brand-soft p-3 text-sm text-brand">
                <input type="checkbox" className="mt-0.5"
                  {...fieldState('consentimento', errors.declaracao_consentimento?.message, true)}
                  {...form.register('declaracao_consentimento')} />
                <span>
                  {published?.consent ?? 'Declaro que estou ciente de que os dados pessoais informados serão utilizados para o cadastro no Prontuário Carioca de Proteção Social.'}
                  {' *'}
                </span>
              </label>
              {errors.declaracao_consentimento && (
                <p id="consentimento-feedback" className="text-sm font-medium text-error">
                  {errors.declaracao_consentimento.message}
                </p>
              )}
              <details className="rounded-lg border border-line bg-surface-muted p-3 text-xs text-muted">
                <summary className="cursor-pointer font-semibold text-brand">
                  Aviso de Privacidade e Direitos do Titular (LGPD — Lei 13.709/2018)
                </summary>
                <div className="mt-2 space-y-1.5 leading-relaxed">
                  <p>
                    <strong>Controlador e finalidade:</strong> Secretaria Municipal de Assistência Social (SMAS / Prefeitura do Rio). Os dados pessoais informados são tratados exclusivamente para criação, atualização e auditoria de contas no Prontuário Carioca de Proteção Social (Art. 7º, III — execução de políticas públicas).
                  </p>
                  <p>
                    <strong>Acesso e segurança:</strong> o acesso é restrito aos administradores e gestores autorizados do órgão selecionado, com registro de auditoria e sem compartilhamento com terceiros não autorizados.
                  </p>
                  <p>
                    <strong>Direitos do titular (Art. 18):</strong> confirmação, correção, eliminação ou anonimização podem ser solicitadas junto à Gerência de Dados (GDS/SMAS) pelo e-mail <span className="font-medium text-ink">gdados.smas@prefeitura.rio</span>.
                  </p>
                </div>
              </details>
            </div>
          </FormSection>

          {catalogsLoading && <Spinner label="Carregando opções do formulário…" />}
          {catalogsFailed && (
            <p role="alert" className="rounded-lg bg-error-soft p-3 text-sm text-error">
              Não foi possível carregar todas as opções do formulário. Atualize a página e tente novamente.
            </p>
          )}
          {authRequiredAlert && !me && (
            <p role="alert" className="rounded-lg bg-error-soft p-3 text-sm text-error">
              Confirme sua conta oficial @prefeitura.rio no topo da página para concluir o envio.
            </p>
          )}
          {create.isError && <p role="alert" className="rounded-lg bg-error-soft p-3 text-sm text-error">{create.error.message}</p>}

          <Card className="flex flex-col gap-2 bg-surface-muted p-4 sm:flex-row sm:p-5">
            <Button type="submit" disabled={catalogsLoading || catalogsFailed || isSubmitting || create.isPending}>
              {create.isPending ? 'Enviando…' : 'Enviar solicitação'}
            </Button>
            <Button variant="outline" disabled={isSubmitting || create.isPending} onClick={clearForm}>Limpar</Button>
          </Card>
        </form>
      </section>
    </div>
  );
}
