import { useId } from 'react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import type { Answer, Question } from './model';

export function QuestionInput({ id: inputId, question, value, error, onChange }: {
  id?: string;
  question: Question;
  error?: string;
  value?: Answer;
  onChange: (value: Answer) => void;
}) {
  const generatedId = useId();
  const id = inputId ?? generatedId;
  const descriptionId = question.description ? `${id}-description` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const accessibility = {
    'aria-describedby': [descriptionId, errorId].filter(Boolean).join(' ') || undefined,
    'aria-invalid': Boolean(error),
  };
  const description = question.description && <p id={descriptionId} className="text-sm text-muted">{question.description}</p>;
  const feedback = error && <p id={errorId} className="text-sm text-error">{error}</p>;
  const label = question.label + (question.required ? ' *' : '');
  const selected = Array.isArray(value) ? value : [];
  const text = typeof value === 'string' || typeof value === 'number' ? value : '';

  if (question.type === 'single' || question.type === 'multiple') {
    return (
      <fieldset className="min-w-0 space-y-1">
        <legend className="text-sm font-medium">{label}</legend>
        {description}
        {question.options.map((option, index) => (
          <label key={option} className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type={question.type === 'single' ? 'radio' : 'checkbox'}
              id={index === 0 ? id : undefined}
              {...accessibility}
              name={id}
              checked={question.type === 'single' ? value === option : selected.includes(option)}
              onChange={(event) => onChange(question.type === 'single' ? option
                : event.target.checked ? [...selected, option] : selected.filter((item) => item !== option))}
            />
            {option}
          </label>
        ))}
        {feedback}
      </fieldset>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {description}
      {question.type === 'select' ? (
        <Select id={id} {...accessibility} aria-required={question.required} value={text} onChange={(event) => onChange(event.target.value)}>
          <option value="">Selecione</option>
          {question.options.map((option) => <option key={option}>{option}</option>)}
        </Select>
      ) : question.type === 'paragraph' ? (
        <textarea id={id} {...accessibility} aria-required={question.required} value={text} maxLength={2000}
          className="min-h-24 rounded-lg border border-control p-3 text-base sm:text-sm"
          onChange={(event) => onChange(event.target.value)} />
      ) : (
        <Input id={id} {...accessibility} aria-required={question.required} value={text} maxLength={200}
          type={question.type === 'number' || question.type === 'date' ? question.type : 'text'}
          step={question.type === 'number' ? 'any' : undefined}
          onChange={(event) => {
            const raw = event.target.value;
            onChange(question.type === 'number' && raw !== '' ? event.target.valueAsNumber : raw);
          }}
        />
      )}
      {feedback}
    </div>
  );
}
