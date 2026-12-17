import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { apiFetch } from '@/lib/api-client';
import { hasOptions, optionalFields, optionalFieldLabels, questionTypes, smasFields, type Answer, type PublishedForm, type Question } from './model';
import { QuestionInput } from './question-input';

export function FormEditor({ orgId, token, master, active = true }: { orgId: number; token: string; master: boolean; active?: boolean }) {
  const path = `/orgs/${orgId}/form`;
  const client = useQueryClient();
  const draft = useQuery({
    queryKey: ['form-draft', orgId, token],
    queryFn: () => apiFetch<{ questions: Question[]; hidden_fields?: string[]; published: PublishedForm }>(`${path}/draft`, { token }),
  });
  const [changes, setChanges] = useState<Question[] | null>(null);
  const [hiddenChanges, setHiddenChanges] = useState<string[] | null>(null);
  const hidden = hiddenChanges ?? draft.data?.hidden_fields ?? [];
  const dirty = changes !== null || hiddenChanges !== null;
  const [preview, setPreview] = useState(false);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const questions = changes ?? draft.data?.questions ?? [];
  const [message, setMessage] = useState('');

  const action = useMutation({
    mutationFn: async (command: 'publish' | 'activate') => {
      if (command === 'activate') return apiFetch(`${path}/activate-smas`, { token, method: 'POST' });
      const body = {
        hidden_fields: hidden,
        questions: questions.map((question) => ({
          ...question, options: question.options.map((option) => option.trim()).filter(Boolean),
        })),
      };
      if (dirty) {
        await apiFetch(`${path}/draft`, { token, method: 'PUT', body });
      }
      return apiFetch(`${path}/publish`, { token, method: 'POST', body });
    },
    onSuccess: async (_data, command) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['form-draft', orgId] }),
        client.invalidateQueries({ queryKey: ['published-form', orgId] }),
        ...(command === 'activate' ? [
          client.invalidateQueries({ queryKey: ['admin-org', orgId] }),
          client.invalidateQueries({ queryKey: ['admin-units', orgId] }),
          client.invalidateQueries({ queryKey: ['units', orgId] }),
          client.invalidateQueries({ queryKey: ['admin-types', orgId] }),
          client.invalidateQueries({ queryKey: ['professional-types', orgId] }),
        ] : []),
      ]);
      if (command !== 'activate') {
        setChanges(null);
        setHiddenChanges(null);
      }
      setMessage(command === 'activate' ? 'Modelo SMAS ativado.' : 'Formulário publicado.');
    },
  });

  function update(id: string, patch: Partial<Question>) {
    setChanges(questions.map((question) => question.id === id ? { ...question, ...patch } : question));
    setMessage('');
  }

  function move(index: number, offset: number) {
    const next = [...questions];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setChanges(next);
    setMessage('');
  }

  return (
    <Card id="formulario" className="scroll-mt-4">
      <CardHeader><CardTitle>Formulário do órgão</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {draft.isPending && <p>Carregando formulário…</p>}
        {draft.isError && <p role="alert">{draft.error.message}</p>}
        {draft.data && (
          <>
            <details className="rounded-xl border border-line bg-surface-muted p-4 text-sm">
              <summary className="cursor-pointer font-medium">Base obrigatória</summary>
              <p className="mt-2">E-mail do solicitante, órgão, unidade, tipo de profissional, tipo de conta, tipo de solicitação,
                nome, e-mail do profissional e declaração de ciência{draft.data.published.model === 'smas' ? ', CPF' : ''}.</p>
              {draft.data.published.model === 'smas' && <p className="mt-2">{smasFields.filter(({ required }) => required).map(({ label }) => label).join(', ')}.</p>}
            </details>
            {master && active && draft.data.published.model !== 'smas' && (
              <Button variant="outline" disabled={action.isPending} onClick={() => action.mutate('activate')}>
                Ativar modelo SMAS
              </Button>
            )}
            <fieldset disabled={action.isPending} className="min-w-0 space-y-4">
              <fieldset className="min-w-0 space-y-2 rounded-xl border border-line px-4 pb-4">
                <legend className="mb-2 rounded-lg bg-brand-soft px-3 py-1.5 text-sm font-semibold text-brand">Perguntas opcionais do modelo</legend>
                {optionalFields(draft.data.published.model).map((field) => (
                  <label key={field} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={!hidden.includes(field)} onChange={(event) => {
                      setHiddenChanges(event.target.checked ? hidden.filter((item) => item !== field) : [...hidden, field]);
                      setMessage('');
                    }} />
                    {optionalFieldLabels[field]}
                  </label>
                ))}
              </fieldset>
              {questions.map((question, index) => (
                <fieldset key={question.id} className="min-w-0 space-y-2 rounded-xl border border-line px-4 pb-4">
                  <legend className="mb-2 max-w-full rounded-lg bg-brand-soft px-3 py-1.5 text-sm font-semibold wrap-anywhere text-brand">
                    {question.label.trim() || `Pergunta extra ${index + 1}`}
                  </legend>
                  <Input aria-label="Enunciado" placeholder="Enunciado da pergunta" value={question.label} maxLength={200}
                    onChange={(event) => update(question.id, { label: event.target.value })} />
                  <Input aria-label="Descrição" placeholder="Descrição opcional" value={question.description}
                    onChange={(event) => update(question.id, { description: event.target.value })} />
                  <Select aria-label="Tipo da pergunta" value={question.type} onChange={(event) => {
                    const type = event.target.value as Question['type'];
                    update(question.id, { type, options: hasOptions(type) ? question.options : [] });
                  }}>
                    {Object.entries(questionTypes).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
                  </Select>
                  {hasOptions(question.type) && (
                    <textarea aria-label="Opções, uma por linha" placeholder="Uma opção por linha"
                      className="w-full rounded-lg border border-control bg-surface p-2 text-ink" value={question.options.join('\n')}
                      onChange={(event) => update(question.id, { options: event.target.value.split('\n') })} />
                  )}
                  <label className="flex gap-2 text-sm">
                    <input type="checkbox" checked={question.required}
                      onChange={(event) => update(question.id, { required: event.target.checked })} />
                    Obrigatória
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" disabled={index === 0} onClick={() => move(index, -1)}>Subir</Button>
                    <Button size="sm" variant="outline" disabled={index === questions.length - 1} onClick={() => move(index, 1)}>Descer</Button>
                    <Button size="sm" variant="ghost" onClick={() => {
                      setChanges(questions.filter((item) => item.id !== question.id));
                      setMessage('');
                    }}>Retirar pergunta</Button>
                  </div>
                </fieldset>
              ))}
              <div className="grid gap-2 border-t border-line pt-4 sm:flex sm:flex-wrap">
                <Button variant="outline" onClick={() => {
                  setChanges([...questions, {
                    id: crypto.randomUUID(), label: '', description: '', type: 'text', required: false, options: [],
                  }]);
                  setMessage('');
                }}>Adicionar pergunta</Button>
                <Button variant="outline" aria-expanded={preview} onClick={() => setPreview(!preview)}>
                  {preview ? 'Fechar prévia' : 'Prévia das perguntas extras'}
                </Button>
                <Button onClick={() => action.mutate('publish')}>
                  {action.isPending && action.variables === 'publish' ? 'Publicando…' : 'Publicar formulário'}
                </Button>
              </div>
            </fieldset>
            {preview && questions.filter((question) => question.label.trim()).map((question) => (
              <QuestionInput key={question.id} question={question} value={answers[question.id]}
                onChange={(value) => setAnswers({ ...answers, [question.id]: value })} />
            ))}
            {message && <p role="status" className="rounded-lg bg-success-soft p-3 text-sm text-success">{message}</p>}
            {action.isError && <p role="alert" className="rounded-lg bg-error-soft p-3 text-sm text-error">{action.error.message}</p>}
          </>
        )}
      </CardContent>
    </Card>
  );
}
