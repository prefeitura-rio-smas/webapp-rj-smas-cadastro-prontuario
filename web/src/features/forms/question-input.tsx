import { useId } from 'react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import type { Answer, Question } from './model';

export function QuestionInput({ question, value, onChange }: {
  question: Question;
  value?: Answer;
  onChange: (value: Answer) => void;
}) {
  const id = useId();
  const label = question.label + (question.required ? ' *' : '');
  const selected = Array.isArray(value) ? value : [];
  const text = typeof value === 'string' || typeof value === 'number' ? value : '';

  if (question.type === 'single' || question.type === 'multiple') {
    return (
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{label}</legend>
        {question.description && <p className="text-sm text-slate-600">{question.description}</p>}
        {question.options.map((option) => (
          <label key={option} className="flex items-center gap-2 text-sm">
            <input
              type={question.type === 'single' ? 'radio' : 'checkbox'}
              name={id}
              checked={question.type === 'single' ? value === option : selected.includes(option)}
              onChange={(event) => onChange(question.type === 'single' ? option
                : event.target.checked ? [...selected, option] : selected.filter((item) => item !== option))}
            />
            {option}
          </label>
        ))}
      </fieldset>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {question.description && <p className="text-sm text-slate-600">{question.description}</p>}
      {question.type === 'select' ? (
        <Select id={id} value={text} onChange={(event) => onChange(event.target.value)}>
          <option value="">Selecione</option>
          {question.options.map((option) => <option key={option}>{option}</option>)}
        </Select>
      ) : question.type === 'paragraph' ? (
        <textarea id={id} value={text} maxLength={2000}
          className="min-h-24 rounded-lg border border-slate-300 p-3"
          onChange={(event) => onChange(event.target.value)} />
      ) : (
        <Input id={id} value={text} maxLength={200}
          type={question.type === 'number' || question.type === 'date' ? question.type : 'text'}
          step={question.type === 'number' ? 'any' : undefined}
          onChange={(event) => {
            const raw = event.target.value;
            onChange(question.type === 'number' && raw !== '' ? event.target.valueAsNumber : raw);
          }}
        />
      )}
    </div>
  );
}
