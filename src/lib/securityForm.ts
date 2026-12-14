import { CUSTOM_QUESTION, SECURITY_QUESTIONS, normalizeAnswer, validateAnswer } from './auth';

export interface SecurityQuestionDraft {
  /** One of SECURITY_QUESTIONS or CUSTOM_QUESTION. */
  choice: string;
  custom: string;
  answer: string;
}

export const emptySecurityDraft = (): SecurityQuestionDraft => ({ choice: SECURITY_QUESTIONS[0], custom: '', answer: '' });

/** The question text that will be stored. */
export const questionText = (d: SecurityQuestionDraft) => (d.choice === CUSTOM_QUESTION ? d.custom.trim().replace(/\s+/g, ' ') : d.choice);

/** Validation for the security question block (shared by registration and settings). */
export function validateSecurityDraft(d: { choice: string; custom: string; answer: string }, password?: string): { custom?: string; answer?: string } {
  const e: { custom?: string; answer?: string } = {};
  if (d.choice === CUSTOM_QUESTION) {
    const q = d.custom.trim();
    if (!q) e.custom = 'Напишіть своє питання';
    else if (q.length < 5) e.custom = 'Питання занадто коротке';
    else if (normalizeAnswer(q) === normalizeAnswer(d.answer)) e.custom = 'Питання не має містити відповідь';
  }
  const a = validateAnswer(d.answer);
  if (a) e.answer = a;
  else if (password && normalizeAnswer(d.answer) === normalizeAnswer(password)) e.answer = 'Відповідь не має збігатися з паролем';
  return e;
}
