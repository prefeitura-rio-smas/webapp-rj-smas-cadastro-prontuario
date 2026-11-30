import { zodResolver } from '@hookform/resolvers/zod';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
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
import type { RequestCreate } from '@/types/api';

const schema = z.object({
  org_id: z.coerce.number().int().positive('Selecione o órgão.'),
  unit_id: z.coerce.number().int().positive('Selecione a unidade.'),
  professional_type_id: z.coerce.number().int().positive('Selecione o tipo de profissional.'),
  tipo_solicitacao: z.enum(['Cadastro', 'Alteração']),
  nome_completo: z.string().trim().min(3, 'Informe o nome completo.'),
  nome_social: z.string().trim().optional(),
  email: z.string().trim().email('E-mail inválido.'),
  cpf: z.string().trim().optional(),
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
  const { token } = useAuth();
  const navigate = useNavigate();
  const orgs = useOrgs(token);
  const create = useCreateRequest(token);

  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(schema),
    defaultValues: {
      org_id: 0,
      unit_id: 0,
      professional_type_id: 0,
      tipo_solicitacao: 'Cadastro',
      nome_completo: '',
      nome_social: '',
      email: '',
      cpf: '',
      declaracao_consentimento: false,
    },
  });

  const orgId = Number(form.watch('org_id')) || null;
  const units = useUnits(token, orgId);
  const professionalTypes = useProfessionalTypes(token, orgId);
  const { errors, isSubmitting } = form.formState;

  useEffect(() => {
    form.setValue('unit_id', 0);
    form.setValue('professional_type_id', 0);
  }, [orgId, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    const payload: RequestCreate = {
      org_id: values.org_id,
      unit_id: values.unit_id,
      professional_type_id: values.professional_type_id,
      tipo_solicitacao: values.tipo_solicitacao,
      nome_completo: values.nome_completo,
      nome_social: values.nome_social || undefined,
      email: values.email,
      cpf: values.cpf || undefined,
      declaracao_consentimento: values.declaracao_consentimento,
    };

    try {
      await create.mutateAsync(payload);
      await navigate({ to: '/minhas-solicitacoes' });
    } catch {
      // o erro da mutation aparece abaixo do formulário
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
            Os campos são os da SMAS. Nesta primeira entrega estão os dados essenciais; os demais
            (nascimento, matrícula, cargo, CBO etc.) entram na próxima fase.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-5 sm:grid-cols-2" onSubmit={onSubmit} noValidate>
            <div className="flex flex-col gap-2 sm:col-span-2">
              <Label htmlFor="org_id">Órgão</Label>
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
              <Label htmlFor="unit_id">Unidade</Label>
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
              <Label htmlFor="professional_type_id">Tipo de profissional</Label>
              <Select
                id="professional_type_id"
                {...form.register('professional_type_id')}
                disabled={!orgId || professionalTypes.isLoading}
              >
                <option value={0}>Selecione o tipo</option>
                {(professionalTypes.data ?? []).map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.nome}
                  </option>
                ))}
              </Select>
              <FieldError message={errors.professional_type_id?.message} />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="tipo_solicitacao">Tipo de solicitação</Label>
              <Select id="tipo_solicitacao" {...form.register('tipo_solicitacao')}>
                <option value="Cadastro">Cadastro</option>
                <option value="Alteração">Alteração</option>
              </Select>
              <FieldError message={errors.tipo_solicitacao?.message} />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="cpf">CPF</Label>
              <Input id="cpf" inputMode="numeric" autoComplete="off" {...form.register('cpf')} />
              <FieldError message={errors.cpf?.message} />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="nome_completo">Nome completo</Label>
              <Input id="nome_completo" autoComplete="name" {...form.register('nome_completo')} />
              <FieldError message={errors.nome_completo?.message} />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="nome_social">Nome social (opcional)</Label>
              <Input id="nome_social" {...form.register('nome_social')} />
              <FieldError message={errors.nome_social?.message} />
            </div>

            <div className="flex flex-col gap-2 sm:col-span-2">
              <Label htmlFor="email">E-mail do profissional</Label>
              <Input id="email" type="email" autoComplete="email" {...form.register('email')} />
              <FieldError message={errors.email?.message} />
            </div>

            <label className="flex items-start gap-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700 sm:col-span-2">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-600"
                {...form.register('declaracao_consentimento')}
              />
              <span>
                Declaro que estou ciente de que os dados pessoais informados serão utilizados para o
                cadastro no Prontuário Carioca de Proteção Social.
              </span>
            </label>
            <div className="sm:col-span-2">
              <FieldError message={errors.declaracao_consentimento?.message} />
            </div>

            {orgs.isError || units.isError || professionalTypes.isError ? (
              <p className="text-sm text-red-700 sm:col-span-2">
                Não foi possível carregar órgãos/unidades/tipos. Verifique a API.
              </p>
            ) : null}

            {create.isError ? (
              <p className="text-sm text-red-700 sm:col-span-2">{create.error.message}</p>
            ) : null}

            <div className="flex items-center gap-3 sm:col-span-2">
              <Button type="submit" disabled={isSubmitting || create.isPending}>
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
