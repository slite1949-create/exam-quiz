export type QuestionType = 'single' | 'multiple' | 'judge' | 'short';

export interface QuestionOption {
  key: string; // 'A', 'B', 'C', 'D', 'E', 'F'
  text: string;
}

export interface Question {
  id: string;
  bankId: string;
  type: QuestionType;
  stem: string;
  options: QuestionOption[];
  answer: string;
  explanation: string;
  fingerprint: string;
  createdAt: number;
  inWrongPool: boolean;
  everWrong: boolean;
  masteredAt?: number;
  wrongCount: number;
  attemptCount: number;
  correctCount: number;
  lastAnsweredAt?: number;
  lastWrongAt?: number;
}

export interface QuestionBank {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export interface AppSettings {
  instantSubmitSingle: boolean;
}

export interface BackupPayload {
  version: number;
  exportedAt: number;
  banks: QuestionBank[];
  questions: Question[];
  settings?: AppSettings;
}

export interface DraftQuestion {
  type: QuestionType;
  stem: string;
  options: QuestionOption[];
  answer: string;
  explanation: string;
}

export interface ColumnMapping {
  stem: string;
  type: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  optionE: string;
  optionF: string;
  singleOptionsCol: string;
  answer: string;
  explanation: string;
}

export interface ImportSummary {
  added: number;
  duplicates: number;
  invalid: number;
  bankName: string;
}

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single: '单选题',
  multiple: '多选题',
  judge: '判断题',
  short: '填空/简答',
};
