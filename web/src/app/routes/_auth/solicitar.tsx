import { useQuery } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useOrgs, useProfessionalTypes, useUnits } from '@/features/catalog/api/queries';
import { useAuth } from '@/features/auth/auth-provider';
import { useCreateRequest } from '@/features/requests/api/queries';
import { accountTypes, smasFields, type Answer, type PublishedForm } from '@/features/forms/model';
import { QuestionInput } from '@/features/forms/question-input';
import { ApiError, apiFetch } from '@/lib/api-client';
import { isValidEmail, isValidPhone } from '@/features/requests/contact';
import { isValidCpf } from '@/features/requests/cpf';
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
  telefone: z.string().trim().refine((value) => !value || isValidPhone(value), 'Telefone inválido. Informe DDD e número.').optional(),
  declaracao_consentimento: z.boolean().refine((value) => value, 'É necessário aceitar a declaração.'),
});

type FormInput = z.input<typeof schema>;
type FormOutput = z.output<typeof schema>;

export const Route = createFileRoute('/_auth/solicitar')({
  component: SolicitarPage,
});

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-xs font-medium text-red-700">{message}</p>;
}

function SolicitarPage() {
  const { token, me } = useAuth();
  const [extra, setExtra] = useState<Record<string, Answer>>({});
  const [standard, setStandard] = useState<Record<string, string>>({});
  const navigate = useNavigate();
  const orgs = useOrgs(token);
  const create = useCreateRequest(token);

  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(schema),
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
      declaracao_consentimento: false,
    },
  });

  const orgId = Number(form.watch('org_id')) || null;
  const configuration = useQuery({
    queryKey: ['published-form', orgId, token],
    queryFn: () => apiFetch<PublishedForm>(`/orgs/${orgId}/form`, { token }),
    enabled: Boolean(orgId && token),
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

  useEffect(() => {
    form.setValue('unit_id', 0);
    form.setValue('professional_type_id', 0);
    form.resetField('telefone');
    setExtra({});
    setStandard({});
  }, [orgId, form]);

  useEffect(() => {
    if (hiddenFields?.includes('cpf')) form.resetField('cpf');
  }, [form, hiddenFields]);

  const onSubmit = form.handleSubmit(async (values) => {
    if (!published) return;
    if (isSmas && !values.cpf) {
      form.setError('cpf', { message: 'Informe o CPF.' }, { shouldFocus: true });
      return;
    }
    if (isSmas && !values.telefone) {
      form.setError('telefone', { message: 'Informe o telefone.' }, { shouldFocus: true });
      return;
    }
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
      telefone: isSmas ? values.telefone || undefined : undefined,
      declaracao_consentimento: values.declaracao_consentimento,
    };

    try {
      await create.mutateAsync(payload);
      await navigate({ to: '/minhas-solicitacoes' });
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
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Nova solicitação</h1>
        <p className="mt-1 text-sm text-slate-600">
          Escolha o órgão; as unidades e os tipos de profissional são os cadastrados pelo gestor daquele
          órgão.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Dados da solicitação</CardTitle>
          <CardDescription>
            Preencha os dados do profissional que precisa de acesso ao AcolheRio.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-5 sm:grid-cols-2" onSubmit={onSubmit} noValidate>
            {isSmas && <p className="text-sm sm:col-span-2">E-mail do solicitante: {me?.email}</p>}
            <div className="flex flex-col gap-2 sm:col-span-2">
              <Label htmlFor="org_id">{isSmas ? 'Qual a sua secretaria?' : 'Órgão'}</Label>
              <Select id="org_id" {...form.register('org_id')} disabled={orgs.isLoading}>
                <option value={0}>Selecione o órgão</option>
                {(orgs.data ?? []).map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.nome}
                  </option>
                ))}
              </Select>
              <FieldError message={errors.org_id?.message} />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="unit_id">{isSmas ? 'Nome do equipamento de referência' : 'Unidade'}</Label>
              <Select id="unit_id" {...form.register('unit_id')} disabled={!orgId || units.isLoading}>
                <option value={0}>Selecione a unidade</option>
                {(units.data ?? []).map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.nome}
                  </option>
                ))}
              </Select>
              <FieldError message={errors.unit_id?.message} />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="professional_type_id">Tipo de profissional (profissão)</Label>
              <Select
                id="professional_type_id"
                {...form.register('professional_type_id')}
                disabled={!orgId || professionalTypes.isLoading}
              >
                <option value={0}>Selecione a profissão</option>
                {(professionalTypes.data ?? []).map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.nome}
                  </option>
                ))}
              </Select>
              <FieldError message={errors.professional_type_id?.message} />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="tipo_conta">Tipo de conta</Label>
              <Select id="tipo_conta" {...form.register('tipo_conta')}>
                <option value="">Selecione o tipo de conta</option>
                {(published?.account_types ?? accountTypes).map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
              <FieldError message={errors.tipo_conta?.message} />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="tipo_solicitacao">Tipo de solicitação</Label>
              <Select id="tipo_solicitacao" {...form.register('tipo_solicitacao')}>
                <option value="Cadastro">Cadastro</option>
                <option value="Alteração">Alteração</option>
              </Select>
              <FieldError message={errors.tipo_solicitacao?.message} />
            </div>

            {!hiddenFields?.includes('cpf') && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="cpf">{isSmas ? 'CPF *' : 'CPF'}</Label>
                <Input
                  id="cpf"
                  inputMode="numeric"
                  autoComplete="off"
                  aria-invalid={Boolean(errors.cpf)}
                  aria-describedby="cpf-feedback"
                  {...form.register('cpf', { onBlur: () => void form.trigger('cpf') })}
                />
                <div id="cpf-feedback" aria-live="polite">
                  <FieldError message={errors.cpf?.message} />
                  {touchedFields.cpf && cpf && isValidCpf(cpf) && !errors.cpf && (
                    <p className="text-xs font-medium text-emerald-700">Dígitos verificadores válidos.</p>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Label htmlFor="nome_completo">Nome completo</Label>
              <Input id="nome_completo" autoComplete="name" {...form.register('nome_completo')} />
              <FieldError message={errors.nome_completo?.message} />
            </div>

            {!hiddenFields?.includes('nome_social') && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="nome_social">Nome social (opcional)</Label>
                {isSmas && <p className="text-sm text-slate-600">Nome pelo qual pessoas trans, travestis e não binárias preferem ser chamadas. Não utilize para apelidos.</p>}
                <Input id="nome_social" {...form.register('nome_social')} />
                <FieldError message={errors.nome_social?.message} />
              </div>
            )}

            <div className="flex flex-col gap-2 sm:col-span-2">
              <Label htmlFor="email">E-mail do profissional</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                aria-invalid={Boolean(errors.email)}
                aria-describedby="email-feedback"
                {...form.register('email', { onBlur: () => void form.trigger('email') })}
              />
              <div id="email-feedback" aria-live="polite">
                <FieldError message={errors.email?.message} />
                {touchedFields.email && email && isValidEmail(email) && !errors.email && (
                  <p className="text-xs font-medium text-emerald-700">E-mail válido.</p>
                )}
              </div>
            </div>

            {isSmas && smasFields.filter(({ key }) => !hiddenFields?.includes(key)).map((field) => {
              const { key, label, required } = field;
              if (key === 'telefone') {
                return (
                  <div key={key} className="flex flex-col gap-2">
                    <Label htmlFor="telefone">{label}{required ? ' *' : ''}</Label>
                    <Input
                      id="telefone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="(21) 99999-9999"
                      aria-invalid={Boolean(errors.telefone)}
                      aria-describedby="telefone-feedback"
                      {...form.register('telefone', { onBlur: () => void form.trigger('telefone') })}
                    />
                    <div id="telefone-feedback" aria-live="polite">
                      <FieldError message={errors.telefone?.message} />
                      {touchedFields.telefone && telefone && isValidPhone(telefone) && !errors.telefone && (
                        <p className="text-xs font-medium text-emerald-700">Telefone válido.</p>
                      )}
                    </div>
                  </div>
                );
              }
              const options = published.choices[key];
              return (
                <div key={key} className="flex flex-col gap-2">
                  <Label htmlFor={key}>{label}{required ? ' *' : ''}</Label>
                  {'description' in field && <p className="text-sm text-slate-600">{field.description}</p>}
                  {options ? <Select id={key} value={standard[key] ?? ''}
                    onChange={(event) => setStandard({ ...standard, [key]: event.target.value })}>
                    <option value="">Selecione</option>
                    {options.map((option) => <option key={option}>{option}</option>)}
                  </Select> : <Input id={key} type={'type' in field ? field.type : 'text'} value={standard[key] ?? ''}
                    onChange={(event) => setStandard({ ...standard, [key]: event.target.value })} />}
                </div>
              );
            })}
            {published?.questions.map((question) => (
              <QuestionInput key={question.id} question={question} value={extra[question.id]}
                onChange={(value) => setExtra({ ...extra, [question.id]: value })} />
            ))}

            <label className="flex items-start gap-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700 sm:col-span-2">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-600"
                {...form.register('declaracao_consentimento')}
              />
              <span>
                {published?.consent ?? 'Declaro que estou ciente de que os dados pessoais informados serão utilizados para o cadastro no Prontuário Carioca de Proteção Social.'}
              </span>
            </label>
            <div className="sm:col-span-2">
              <FieldError message={errors.declaracao_consentimento?.message} />
            </div>

            {orgs.isError || units.isError || professionalTypes.isError || configuration.isError ? (
              <p className="text-sm text-red-700 sm:col-span-2">
                Não foi possível carregar órgãos/unidades/tipos. Verifique a API.
              </p>
            ) : null}

            {create.isError ? (
              <p className="text-sm text-red-700 sm:col-span-2">{create.error.message}</p>
            ) : null}

            <div className="flex items-center gap-3 sm:col-span-2">
              <Button type="submit" disabled={!published || isSubmitting || create.isPending}>
                {create.isPending ? 'Enviando…' : 'Enviar solicitação'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  form.reset();
                }}
              >
                Limpar
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
