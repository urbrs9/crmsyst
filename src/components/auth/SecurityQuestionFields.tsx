import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import Input from '../ui/Input';
import { CUSTOM_QUESTION, SECURITY_QUESTIONS } from '../../lib/auth';
import type { SecurityQuestionDraft } from '../../lib/securityForm';

interface Props {
  value: SecurityQuestionDraft;
  onChange: (v: SecurityQuestionDraft) => void;
  errors?: { custom?: string; answer?: string };
  idPrefix?: string;
}

const SecurityQuestionFields: React.FC<Props> = ({ value, onChange, errors, idPrefix = 'sq' }) => {
  const [show, setShow] = useState(false);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor={`${idPrefix}-choice`} className="text-sm font-medium text-brand-text/80 ml-1">
            Секретне питання *
          </label>
          <select
            id={`${idPrefix}-choice`}
            name="securityChoice"
            value={value.choice}
            onChange={e => onChange({ ...value, choice: e.target.value })}
            className="w-full px-4 py-2.5 bg-white border border-brand-accent/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-accent/30"
          >
            {SECURITY_QUESTIONS.map(q => (
              <option key={q} value={q}>{q}</option>
            ))}
            <option value={CUSTOM_QUESTION}>Своє питання…</option>
          </select>
        </div>
        <div className="relative">
          <Input
            name="securityAnswer"
            label="Відповідь *"
            type={show ? 'text' : 'password'}
            autoComplete="off"
            value={value.answer}
            onChange={e => onChange({ ...value, answer: e.target.value })}
            error={errors?.answer}
            className="pr-11"
          />
          <button
            type="button"
            onClick={() => setShow(s => !s)}
            className="absolute right-3 top-[2.35rem] text-brand-text/50 hover:text-brand-text"
            aria-label={show ? 'Сховати відповідь' : 'Показати відповідь'}
          >
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
      </div>
      {value.choice === CUSTOM_QUESTION && (
        <Input
          name="securityCustom"
          label="Ваше питання *"
          placeholder="Напр. «Як звали мою першу вчительку?»"
          maxLength={120}
          value={value.custom}
          onChange={e => onChange({ ...value, custom: e.target.value })}
          error={errors?.custom}
        />
      )}
      <p className="text-xs text-brand-text/50 ml-1">Регістр і зайві пробіли у відповіді не враховуються. Оберіть те, що знаєте лише ви.</p>
    </div>
  );
};

export default SecurityQuestionFields;
