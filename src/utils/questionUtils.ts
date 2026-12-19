import type { DraftQuestion, Question, QuestionOption, QuestionType } from '../types';

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function normalizeText(text: string): string {
  return text
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u3000/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeFingerprint(stem: string, options: QuestionOption[]): string {
  const normStem = normalizeText(stem).toLowerCase();
  const normOpts = options
    .map((o) => normalizeText(o.text).toLowerCase())
    .filter(Boolean)
    .join('|');
  return `${normStem}##${normOpts}`;
}

export function createQuestionFromDraft(draft: DraftQuestion, bankId: string): Question {
  const cleanStem = draft.stem.trim();
  const cleanOptions = draft.options.map((o) => ({
    key: o.key.toUpperCase(),
    text: o.text.trim(),
  }));
  return {
    id: generateId('q'),
    bankId,
    type: draft.type,
    stem: cleanStem,
    options: cleanOptions,
    answer: draft.answer.trim(),
    explanation: draft.explanation.trim(),
    fingerprint: computeFingerprint(cleanStem, cleanOptions),
    createdAt: Date.now(),
    inWrongPool: false,
    everWrong: false,
    wrongCount: 0,
    attemptCount: 0,
    correctCount: 0,
  };
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function normalizeChoiceAnswer(raw: string): string {
  const letters = raw
    .toUpperCase()
    .replace(/[^A-F]/g, '')
    .split('');
  return Array.from(new Set(letters)).sort().join('');
}

export function parseJudgeAnswer(raw: string): '正确' | '错误' | null {
  const v = normalizeText(raw).toLowerCase();
  if (!v) return null;
  if (['正确', '对', '是', 't', 'true', '√', '✓', 'y', 'yes', '1'].includes(v)) {
    return '正确';
  }
  if (['错误', '错', '否', 'f', 'false', '×', '✕', 'x', 'n', 'no', '0'].includes(v)) {
    return '错误';
  }
  return null;
}

export function isObjectiveCorrect(question: Question, selectedKeys: string[]): boolean {
  if (question.type === 'judge') {
    const userVal = selectedKeys[0] ?? '';
    return userVal === question.answer;
  }
  if (question.type === 'single' || question.type === 'multiple') {
    const userAns = Array.from(new Set(selectedKeys.map((k) => k.toUpperCase())))
      .sort()
      .join('');
    const stdAns = normalizeChoiceAnswer(question.answer);
    return userAns.length > 0 && userAns === stdAns;
  }
  return false;
}

export function formatTypeBadgeColor(type: QuestionType): string {
  switch (type) {
    case 'single':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'multiple':
      return 'bg-violet-50 text-violet-700 border-violet-200';
    case 'judge':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'short':
      return 'bg-teal-50 text-teal-700 border-teal-200';
  }
}

export function formatRelativeTime(timestamp?: number): string {
  if (!timestamp) return '从未';
  const diff = Date.now() - timestamp;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return '刚刚';
  if (mins < 60) return `${mins} 分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  return new Date(timestamp).toLocaleDateString('zh-CN');
}
