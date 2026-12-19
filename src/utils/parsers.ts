import type { BackupPayload, ColumnMapping, DraftQuestion, QuestionOption, QuestionType } from '../types';
import { normalizeChoiceAnswer, normalizeText, parseJudgeAnswer } from './questionUtils';

export interface TableParseResult {
  kind: 'table';
  fileName: string;
  headers: string[];
  rows: Record<string, string>[];
  suggestedMapping: ColumnMapping;
}

export interface DirectDraftsResult {
  kind: 'drafts';
  fileName: string;
  drafts: DraftQuestion[];
  invalidCount: number;
}

export interface BackupParseResult {
  kind: 'backup';
  fileName: string;
  payload: BackupPayload;
}

export type ParsedFileResult = TableParseResult | DirectDraftsResult | BackupParseResult;

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

function cleanOptionCellText(raw: string, key: string): string {
  const trimmed = raw.trim();
  const re = new RegExp(`^${key}\\s*[\\.、:：\\)\\）\\s]\\s*`, 'i');
  return trimmed.replace(re, '').trim();
}

function parseExplicitType(raw: string): QuestionType | null {
  const v = normalizeText(raw).toLowerCase();
  if (!v) return null;
  if (v.includes('多选') || v.includes('不定项') || v === 'multiple' || v === 'multi') return 'multiple';
  if (v.includes('单选') || v === 'single' || v === 'choice') return 'single';
  if (v.includes('判断') || v.includes('是非') || v === 'judge' || v === 'boolean' || v === 'tf') return 'judge';
  if (
    v.includes('填空') ||
    v.includes('简答') ||
    v.includes('问答') ||
    v.includes('论述') ||
    v.includes('名词解释') ||
    v.includes('计算') ||
    v.includes('主观') ||
    v === 'short' ||
    v === 'fill' ||
    v === 'essay'
  ) {
    return 'short';
  }
  return null;
}

function parseSingleColumnOptions(raw: string): QuestionOption[] {
  const text = raw.trim();
  if (!text) return [];
  // Try splitting by explicit A. / B. / C. / D. markers first
  const markerRegex = /(?:^|[\n\r|；;])\s*([A-F])\s*[\\.、:：\)）]\s*/gi;
  const matches = Array.from(text.matchAll(markerRegex));
  if (matches.length >= 2) {
    const result: QuestionOption[] = [];
    for (let i = 0; i < matches.length; i++) {
      const key = matches[i][1].toUpperCase();
      const start = (matches[i].index ?? 0) + matches[i][0].length;
      const end = i + 1 < matches.length ? (matches[i + 1].index ?? text.length) : text.length;
      const body = text.slice(start, end).replace(/[|；;]\s*$/, '').trim();
      if (body) {
        result.push({ key, text: body });
      }
    }
    if (result.length >= 2) return result;
  }

  // Fallback: split by newline or pipe or semicolon
  const parts = text
    .split(/\r?\n|\s*\|\s*|\s*[；;]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return [];
  return parts.slice(0, 6).map((part, idx) => {
    const key = OPTION_KEYS[idx];
    return { key, text: cleanOptionCellText(part, key) };
  });
}

function isJudgeOptionPair(options: QuestionOption[]): boolean {
  if (options.length !== 2) return false;
  const a = parseJudgeAnswer(options[0].text);
  const b = parseJudgeAnswer(options[1].text);
  return a !== null && b !== null && a !== b;
}

export function buildDraftQuestion(params: {
  stem: string;
  explicitType?: string;
  options: QuestionOption[];
  answer: string;
  explanation?: string;
}): DraftQuestion | null {
  const stem = params.stem.trim();
  const rawAnswer = params.answer.trim();
  const explanation = (params.explanation ?? '').trim();
  if (!stem || !rawAnswer) return null;

  let options = params.options.filter((o) => o.text.trim().length > 0);
  let type = parseExplicitType(params.explicitType ?? '');

  if (!type) {
    if (options.length === 0) {
      const judgeAns = parseJudgeAnswer(rawAnswer);
      type = judgeAns ? 'judge' : 'short';
    } else if (isJudgeOptionPair(options)) {
      type = 'judge';
    } else {
      const normalizedLetters = normalizeChoiceAnswer(rawAnswer);
      const validLetters = normalizedLetters
        .split('')
        .filter((ch) => options.some((o) => o.key === ch));
      if (validLetters.length > 1) {
        type = 'multiple';
      } else {
        type = 'single';
      }
    }
  }

  if (type === 'judge') {
    let judgeAns = parseJudgeAnswer(rawAnswer);
    if (!judgeAns && options.length === 2) {
      const letter = normalizeChoiceAnswer(rawAnswer);
      const matchedOpt = options.find((o) => o.key === letter);
      if (matchedOpt) {
        judgeAns = parseJudgeAnswer(matchedOpt.text);
      }
    }
    if (!judgeAns) {
      // Fallback: treat A as 正确, B as 错误
      const letter = normalizeChoiceAnswer(rawAnswer);
      if (letter === 'A') judgeAns = '正确';
      else if (letter === 'B') judgeAns = '错误';
      else return null;
    }
    return {
      type: 'judge',
      stem,
      options: [
        { key: 'A', text: '正确' },
        { key: 'B', text: '错误' },
      ],
      answer: judgeAns,
      explanation,
    };
  }

  if (type === 'short') {
    return {
      type: 'short',
      stem,
      options: [],
      answer: rawAnswer,
      explanation,
    };
  }

  // Single or Multiple choice
  if (options.length === 0) {
    // Graceful downgrade to short answer if choice options are missing
    return {
      type: 'short',
      stem,
      options: [],
      answer: rawAnswer,
      explanation,
    };
  }

  let normalized = normalizeChoiceAnswer(rawAnswer);
  // Check if all extracted letters actually exist in options; if not, try matching by option text
  const validLetters = normalized
    .split('')
    .filter((ch) => options.some((o) => o.key === ch));

  if (validLetters.length > 0) {
    normalized = validLetters.join('');
  } else {
    const matchedByText = options.find(
      (o) => normalizeText(o.text).toLowerCase() === normalizeText(rawAnswer).toLowerCase()
    );
    if (matchedByText) {
      normalized = matchedByText.key;
    } else {
      return null;
    }
  }

  if (normalized.length > 1) {
    type = 'multiple';
  }

  options = options.map((o) => ({ key: o.key.toUpperCase(), text: o.text.trim() }));

  return {
    type,
    stem,
    options,
    answer: normalized,
    explanation,
  };
}

export function autoDetectColumnMapping(headers: string[]): ColumnMapping {
  const findHeader = (patterns: RegExp[]): string => {
    for (const pattern of patterns) {
      const found = headers.find((h) => pattern.test(h.trim()));
      if (found) return found;
    }
    return '';
  };

  return {
    stem: findHeader([/^题干$/i, /^题目$/i, /^问题$/i, /^试题(内容)?$/i, /题干|题目|question|stem/i]),
    type: findHeader([/^题型$/i, /^题目类型$/i, /^类型$/i, /题型|type/i]),
    optionA: findHeader([/^选项\s*A$/i, /^A\s*选项$/i, /^A$/i, /^option[\s_-]*A$/i]),
    optionB: findHeader([/^选项\s*B$/i, /^B\s*选项$/i, /^B$/i, /^option[\s_-]*B$/i]),
    optionC: findHeader([/^选项\s*C$/i, /^C\s*选项$/i, /^C$/i, /^option[\s_-]*C$/i]),
    optionD: findHeader([/^选项\s*D$/i, /^D\s*选项$/i, /^D$/i, /^option[\s_-]*D$/i]),
    optionE: findHeader([/^选项\s*E$/i, /^E\s*选项$/i, /^E$/i, /^option[\s_-]*E$/i]),
    optionF: findHeader([/^选项\s*F$/i, /^F\s*选项$/i, /^F$/i, /^option[\s_-]*F$/i]),
    singleOptionsCol: findHeader([/^选项$/i, /^备选项$/i, /^options$/i]),
    answer: findHeader([/^正确答案$/i, /^标准答案$/i, /^参考答案$/i, /^答案$/i, /答案|answer|correct/i]),
    explanation: findHeader([/^解析$/i, /^答案解析$/i, /^题目解析$/i, /^详解$/i, /解析|详解|explanation|analysis/i]),
  };
}

export function convertTableRowsToDrafts(
  rows: Record<string, string>[],
  mapping: ColumnMapping
): { drafts: DraftQuestion[]; invalidCount: number } {
  const drafts: DraftQuestion[] = [];
  let invalidCount = 0;

  const optCols: { key: string; col: string }[] = [
    { key: 'A', col: mapping.optionA },
    { key: 'B', col: mapping.optionB },
    { key: 'C', col: mapping.optionC },
    { key: 'D', col: mapping.optionD },
    { key: 'E', col: mapping.optionE },
    { key: 'F', col: mapping.optionF },
  ];

  for (const row of rows) {
    const stem = (mapping.stem ? row[mapping.stem] : '') ?? '';
    const answer = (mapping.answer ? row[mapping.answer] : '') ?? '';
    const explanation = (mapping.explanation ? row[mapping.explanation] : '') ?? '';
    const explicitType = (mapping.type ? row[mapping.type] : '') ?? '';

    if (!stem.trim() && !answer.trim()) {
      continue; // Skip completely blank rows
    }

    let options: QuestionOption[] = [];
    for (const { key, col } of optCols) {
      if (!col) continue;
      const cell = (row[col] ?? '').trim();
      if (cell) {
        options.push({ key, text: cleanOptionCellText(cell, key) });
      }
    }

    if (options.length === 0 && mapping.singleOptionsCol) {
      const singleRaw = row[mapping.singleOptionsCol] ?? '';
      options = parseSingleColumnOptions(singleRaw);
    }

    const draft = buildDraftQuestion({
      stem,
      explicitType,
      options,
      answer,
      explanation,
    });

    if (draft) {
      drafts.push(draft);
    } else {
      invalidCount++;
    }
  }

  return { drafts, invalidCount };
}

function decodeTextBuffer(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    try {
      return new TextDecoder('gb18030').decode(buffer);
    } catch {
      return new TextDecoder('utf-8').decode(buffer);
    }
  }
}

export function parsePlainTextQuestions(text: string): { drafts: DraftQuestion[]; invalidCount: number } {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return { drafts: [], invalidCount: 0 };

  // Split by blank lines or question numbering starts when there are no blank lines
  let blocks = normalized
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (blocks.length === 1 && /\n\s*\d+[\\.、\)）]/.test(normalized)) {
    blocks = normalized
      .split(/\n(?=\s*\d+[\\.、\)）])/)
      .map((b) => b.trim())
      .filter(Boolean);
  }

  const drafts: DraftQuestion[] = [];
  let invalidCount = 0;

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    const stemLines: string[] = [];
    const options: QuestionOption[] = [];
    let answer = '';
    let explanation = '';
    let explicitType = '';
    let section: 'stem' | 'options' | 'answer' | 'explanation' = 'stem';

    for (const line of lines) {
      const typeMatch = line.match(/^(?:题型|类型)\s*[:：]\s*(.+)$/);
      if (typeMatch) {
        explicitType = typeMatch[1].trim();
        continue;
      }

      const ansMatch = line.match(/^(?:正确答案|标准答案|参考答案|答案|Answer)\s*[:：]\s*(.*)$/i);
      if (ansMatch) {
        answer = ansMatch[1].trim();
        section = 'answer';
        continue;
      }

      const expMatch = line.match(/^(?:答案解析|题目解析|解析|详解|Explanation)\s*[:：]\s*(.*)$/i);
      if (expMatch) {
        explanation = expMatch[1].trim();
        section = 'explanation';
        continue;
      }

      const optMatch = line.match(/^([A-F])\s*[\\.、:：\)）\s]\s*(.+)$/i);
      if (optMatch && section !== 'answer' && section !== 'explanation') {
        options.push({
          key: optMatch[1].toUpperCase(),
          text: optMatch[2].trim(),
        });
        section = 'options';
        continue;
      }

      if (section === 'explanation') {
        explanation = explanation ? `${explanation}\n${line}` : line;
      } else if (section === 'answer') {
        answer = answer ? `${answer}\n${line}` : line;
      } else if (section === 'options' && options.length > 0) {
        options[options.length - 1].text += ` ${line}`;
      } else {
        const cleanedLine =
          stemLines.length === 0
            ? line.replace(/^(?:第?\s*\d+\s*[题\\.、\)）]|[(（]\d+[)）])\s*/, '')
            : line;
        stemLines.push(cleanedLine);
      }
    }

    const stem = stemLines.join('\n').trim();
    // Detect inline type prefix like [单选题] or （多选题）
    const inlineTypeMatch = stem.match(/^[[\[【(（](单选|多选|判断|填空|简答|单选题|多选题|判断题|填空题|简答题)[\]】)）]\s*/);
    let cleanStem = stem;
    if (inlineTypeMatch && !explicitType) {
      explicitType = inlineTypeMatch[1];
      cleanStem = stem.slice(inlineTypeMatch[0].length).trim();
    }

    const draft = buildDraftQuestion({
      stem: cleanStem,
      explicitType,
      options,
      answer,
      explanation,
    });
    if (draft) {
      drafts.push(draft);
    } else {
      invalidCount++;
    }
  }

  return { drafts, invalidCount };
}

function parseJsonContent(text: string, fileName: string): ParsedFileResult {
  const data = JSON.parse(text) as unknown;

  // Check if it is a full backup file
  if (
    data &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    'banks' in data &&
    'questions' in data &&
    Array.isArray((data as BackupPayload).banks) &&
    Array.isArray((data as BackupPayload).questions)
  ) {
    return {
      kind: 'backup',
      fileName,
      payload: data as BackupPayload,
    };
  }

  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && 'questions' in data && Array.isArray((data as { questions: unknown[] }).questions)
      ? (data as { questions: unknown[] }).questions
      : [];

  const drafts: DraftQuestion[] = [];
  let invalidCount = 0;

  for (const item of list) {
    if (!item || typeof item !== 'object') {
      invalidCount++;
      continue;
    }
    const obj = item as Record<string, unknown>;
    const stem = String(obj.stem ?? obj['题干'] ?? obj['题目'] ?? obj.question ?? '').trim();
    const answer = String(obj.answer ?? obj['正确答案'] ?? obj['答案'] ?? '').trim();
    const explanation = String(obj.explanation ?? obj['解析'] ?? obj['答案解析'] ?? '').trim();
    const explicitType = String(obj.type ?? obj['题型'] ?? '').trim();

    let options: QuestionOption[] = [];
    if (Array.isArray(obj.options)) {
      options = obj.options
        .map((opt, idx) => {
          if (typeof opt === 'string') {
            const key = OPTION_KEYS[idx] ?? String.fromCharCode(65 + idx);
            return { key, text: cleanOptionCellText(opt, key) };
          }
          if (opt && typeof opt === 'object') {
            const o = opt as Record<string, unknown>;
            const key = String(o.key ?? OPTION_KEYS[idx] ?? 'A').toUpperCase();
            const textVal = String(o.text ?? o.label ?? o.value ?? '').trim();
            return { key, text: textVal };
          }
          return { key: '', text: '' };
        })
        .filter((o) => o.key && o.text);
    } else if (typeof obj['选项'] === 'string') {
      options = parseSingleColumnOptions(obj['选项']);
    } else {
      for (const key of OPTION_KEYS) {
        const val = obj[`选项${key}`] ?? obj[`option${key}`] ?? obj[key];
        if (val !== undefined && val !== null && String(val).trim()) {
          options.push({ key, text: cleanOptionCellText(String(val), key) });
        }
      }
    }

    const draft = buildDraftQuestion({ stem, explicitType, options, answer, explanation });
    if (draft) {
      drafts.push(draft);
    } else {
      invalidCount++;
    }
  }

  return {
    kind: 'drafts',
    fileName,
    drafts,
    invalidCount,
  };
}

export async function parseUploadedFile(file: File): Promise<ParsedFileResult> {
  const lowerName = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();

  if (lowerName.endsWith('.json')) {
    const text = decodeTextBuffer(buffer);
    return parseJsonContent(text, file.name);
  }

  if (lowerName.endsWith('.txt') || lowerName.endsWith('.md')) {
    const text = decodeTextBuffer(buffer);
    const { drafts, invalidCount } = parsePlainTextQuestions(text);
    return {
      kind: 'drafts',
      fileName: file.name,
      drafts,
      invalidCount,
    };
  }

  // Excel (.xlsx, .xls) or CSV / TSV
  const XLSX = await import('xlsx');
  let workbook: import('xlsx').WorkBook;
  if (lowerName.endsWith('.csv') || lowerName.endsWith('.tsv')) {
    const text = decodeTextBuffer(buffer);
    workbook = XLSX.read(text, { type: 'string' });
  } else {
    workbook = XLSX.read(buffer, { type: 'array' });
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('表格文件中没有找到任何工作表');
  }
  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (matrix.length < 2) {
    throw new Error('表格内容为空或缺少数据行（需要包含表头与至少一行题目）');
  }

  const rawHeaders = (matrix[0] ?? []).map((cell, idx) => {
    const text = String(cell ?? '').trim();
    return text || `列${idx + 1}`;
  });

  // Ensure unique header names
  const seen = new Map<string, number>();
  const headers = rawHeaders.map((h) => {
    const count = seen.get(h) ?? 0;
    seen.set(h, count + 1);
    return count === 0 ? h : `${h}_${count + 1}`;
  });

  const rows: Record<string, string>[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const rawRow = matrix[i] ?? [];
    const obj: Record<string, string> = {};
    let hasAnyValue = false;
    headers.forEach((h, idx) => {
      const val = rawRow[idx] === undefined || rawRow[idx] === null ? '' : String(rawRow[idx]);
      if (val.trim()) hasAnyValue = true;
      obj[h] = val;
    });
    if (hasAnyValue) {
      rows.push(obj);
    }
  }

  return {
    kind: 'table',
    fileName: file.name,
    headers,
    rows,
    suggestedMapping: autoDetectColumnMapping(headers),
  };
}

const TEMPLATE_ROWS = [
  {
    题干: '在 HTTP 协议中，状态码 200 表示什么含义？',
    题型: '单选',
    选项A: '请求成功',
    选项B: '未找到资源',
    选项C: '禁止访问',
    选项D: '服务器错误',
    正确答案: 'A',
    解析: 'HTTP 200 OK 表示客户端请求已成功被服务器处理。',
  },
  {
    题干: '以下哪些属于前端三大基础技术？',
    题型: '多选',
    选项A: 'HTML',
    选项B: 'CSS',
    选项C: 'JavaScript',
    选项D: 'MySQL',
    正确答案: 'ABC',
    解析: 'HTML 负责结构，CSS 负责样式，JavaScript 负责交互；MySQL 是关系型数据库。',
  },
  {
    题干: '队列是一种遵循“后进先出”原则的数据结构。',
    题型: '判断',
    选项A: '正确',
    选项B: '错误',
    选项C: '',
    选项D: '',
    正确答案: '错误',
    解析: '队列是先进先出（FIFO），栈才是后进先出（LIFO）。',
  },
  {
    题干: '简述关系型数据库中“主键”的两个基本特征。',
    题型: '简答',
    选项A: '',
    选项B: '',
    选项C: '',
    选项D: '',
    正确答案: '1. 唯一性（不能重复）；2. 非空性（不能为 NULL）。',
    解析: '主键用于唯一标识表中的每一条记录，因此必须非空且唯一。',
  },
];

export async function downloadExcelTemplate(): Promise<void> {
  const XLSX = await import('xlsx');
  const worksheet = XLSX.utils.json_to_sheet(TEMPLATE_ROWS);
  worksheet['!cols'] = [
    { wch: 38 },
    { wch: 10 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 38 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, '题库模板');
  XLSX.writeFile(workbook, '期末刷题_标准题库模板.xlsx');
}

export function downloadCsvTemplate(): void {
  const headers = ['题干', '题型', '选项A', '选项B', '选项C', '选项D', '正确答案', '解析'];
  const escapeCsv = (val: string) => {
    if (/[",\n\r]/.test(val)) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };
  const lines = [
    headers.join(','),
    ...TEMPLATE_ROWS.map((r) =>
      headers.map((h) => escapeCsv(r[h as keyof typeof r] ?? '')).join(',')
    ),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, '期末刷题_标准题库模板.csv');
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
