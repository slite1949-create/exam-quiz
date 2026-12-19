import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  HardDriveDownload,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  QUESTION_TYPE_LABELS,
  type BackupPayload,
  type ColumnMapping,
  type DraftQuestion,
  type ImportSummary,
  type Question,
  type QuestionBank,
  type QuestionType,
} from '../types';
import {
  buildDraftQuestion,
  convertTableRowsToDrafts,
  downloadCsvTemplate,
  downloadExcelTemplate,
  parsePlainTextQuestions,
  parseUploadedFile,
  type ParsedFileResult,
} from '../utils/parsers';
import { computeFingerprint } from '../utils/questionUtils';

interface ImportAndBanksViewProps {
  banks: QuestionBank[];
  questions: Question[];
  onCommitImport: (params: {
    drafts: DraftQuestion[];
    invalidCount: number;
    targetBankId: string | 'new';
    newBankName: string;
    dedupeAcrossAllBanks: boolean;
  }) => ImportSummary;
  onRestoreBackup: (payload: BackupPayload, mode: 'replace' | 'merge') => void;
  onExportBackup: () => void;
  onDeleteBank: (bankId: string) => void;
  onRenameBank: (bankId: string, newName: string) => void;
  onDeleteQuestion: (questionId: string) => void;
  onStartBankPractice: (bankId: string) => void;
  onLoadDemo: () => void;
  onClearAll: () => void;
}

type SubTab = 'import' | 'manage';

const TEXT_PASTE_PLACEHOLDER = `示例格式（支持单选 / 多选 / 判断 / 简答）：

1. 气体传感器有哪几种主要类型？
A. 烧结型和薄膜型
B. 烧结型、薄膜型和厚膜型
C. 半导体型和绝缘体型
D. 薄膜型和厚膜型
答案：B
解析：常见半导体气体传感器按结构分为烧结型、薄膜型和厚膜型。

2. 进程是资源分配的基本单位，线程是 CPU 调度的基本单位。
答案：正确
解析：同一进程内的多个线程共享该进程的地址空间。`;

export const ImportAndBanksView: React.FC<ImportAndBanksViewProps> = ({
  banks,
  questions,
  onCommitImport,
  onRestoreBackup,
  onExportBackup,
  onDeleteBank,
  onRenameBank,
  onDeleteQuestion,
  onStartBankPractice,
  onLoadDemo,
  onClearAll,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('import');
  const [importMode, setImportMode] = useState<'file' | 'paste' | 'manual'>('file');
  const [isDragging, setIsDragging] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsedResult, setParsedResult] = useState<ParsedFileResult | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);

  const [targetBankId, setTargetBankId] = useState<string>('new');
  const [newBankName, setNewBankName] = useState<string>('');
  const [dedupeAllBanks, setDedupeAllBanks] = useState<boolean>(false);
  const [lastSummary, setLastSummary] = useState<ImportSummary | null>(null);

  const [pasteText, setPasteText] = useState('');

  const [manualType, setManualType] = useState<QuestionType>('single');
  const [manualStem, setManualStem] = useState('');
  const [manualOpts, setManualOpts] = useState({ A: '', B: '', C: '', D: '' });
  const [manualAnswer, setManualAnswer] = useState('');
  const [manualExplanation, setManualExplanation] = useState('');
  const [manualBankId, setManualBankId] = useState<string>(banks[0]?.id ?? 'new');
  const [manualNewBank, setManualNewBank] = useState('自定义题库');

  const [inspectBankId, setInspectBankId] = useState<string | null>(null);
  const [bankSearch, setBankSearch] = useState('');
  const [renamingBankId, setRenamingBankId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileSelected = async (file: File) => {
    setParseError(null);
    setLastSummary(null);
    try {
      const result = await parseUploadedFile(file);
      setParsedResult(result);
      if (result.kind === 'table') {
        setMapping(result.suggestedMapping);
      } else {
        setMapping(null);
      }
      const baseName = file.name.replace(/\.[^.]+$/, '').trim() || '导入题库';
      setNewBankName(baseName);
      setTargetBankId('new');
    } catch (err) {
      setParsedResult(null);
      setMapping(null);
      setParseError(err instanceof Error ? err.message : '解析文件失败，请检查文件格式。');
    }
  };

  const previewData = useMemo(() => {
    if (!parsedResult || parsedResult.kind === 'backup') return null;
    if (parsedResult.kind === 'drafts') {
      return {
        drafts: parsedResult.drafts,
        invalidCount: parsedResult.invalidCount,
      };
    }
    if (!mapping) return null;
    return convertTableRowsToDrafts(parsedResult.rows, mapping);
  }, [parsedResult, mapping]);

  const duplicateEstimate = useMemo(() => {
    if (!previewData) return 0;
    const existingSet = new Set(
      questions
        .filter((q) => dedupeAllBanks || (targetBankId !== 'new' && q.bankId === targetBankId))
        .map((q) => q.fingerprint)
    );
    const seen = new Set<string>(existingSet);
    let dup = 0;
    for (const d of previewData.drafts) {
      const fp = computeFingerprint(d.stem, d.options);
      if (seen.has(fp)) dup++;
      else seen.add(fp);
    }
    return dup;
  }, [previewData, questions, dedupeAllBanks, targetBankId]);

  const handleConfirmFileImport = () => {
    if (!previewData) return;
    const summary = onCommitImport({
      drafts: previewData.drafts,
      invalidCount: previewData.invalidCount,
      targetBankId,
      newBankName: newBankName.trim() || '未命名题库',
      dedupeAcrossAllBanks: dedupeAllBanks,
    });
    setLastSummary(summary);
    setParsedResult(null);
    setMapping(null);
  };

  const handlePasteParse = () => {
    setParseError(null);
    setLastSummary(null);
    const { drafts, invalidCount } = parsePlainTextQuestions(pasteText);
    if (drafts.length === 0) {
      setParseError('未能识别到有效题目，请确认每题包含「题干」和「答案：xxx」。');
      return;
    }
    setParsedResult({
      kind: 'drafts',
      fileName: '粘贴文本导入',
      drafts,
      invalidCount,
    });
    setNewBankName(`文本导入_${new Date().toLocaleDateString('zh-CN')}`);
    setTargetBankId(banks.length > 0 ? banks[0].id : 'new');
  };

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setParseError(null);
    const options =
      manualType === 'single' || manualType === 'multiple'
        ? (['A', 'B', 'C', 'D'] as const)
            .map((key) => ({ key, text: manualOpts[key].trim() }))
            .filter((o) => o.text)
        : manualType === 'judge'
          ? [
              { key: 'A', text: '正确' },
              { key: 'B', text: '错误' },
            ]
          : [];

    const draft = buildDraftQuestion({
      stem: manualStem,
      explicitType: QUESTION_TYPE_LABELS[manualType],
      options,
      answer: manualAnswer,
      explanation: manualExplanation,
    });

    if (!draft) {
      setParseError('请完整填写题干、选项（选择题）和有效的正确答案。');
      return;
    }

    const summary = onCommitImport({
      drafts: [draft],
      invalidCount: 0,
      targetBankId: banks.some((b) => b.id === manualBankId) ? manualBankId : 'new',
      newBankName: manualNewBank.trim() || '自定义题库',
      dedupeAcrossAllBanks: false,
    });
    setLastSummary(summary);
    setManualStem('');
    setManualOpts({ A: '', B: '', C: '', D: '' });
    setManualAnswer('');
    setManualExplanation('');
  };

  const inspectedQuestions = useMemo(() => {
    if (!inspectBankId) return [];
    const kw = bankSearch.trim().toLowerCase();
    return questions.filter((q) => {
      if (q.bankId !== inspectBankId) return false;
      if (!kw) return true;
      return `${q.stem} ${q.answer} ${q.explanation}`.toLowerCase().includes(kw);
    });
  }, [inspectBankId, questions, bankSearch]);

  return (
    <div className="pb-20 sm:pb-8">
      {/* Top Sub-Tab Strip */}
      <div className="flex items-center gap-6 border-b border-[#EBECEF] bg-white px-5 pt-3 sm:rounded-t-lg sm:border sm:px-8">
        <button
          onClick={() => setSubTab('import')}
          className={`relative pb-3 text-[14.5px] font-medium transition ${
            subTab === 'import' ? 'text-[#3A8BFF]' : 'text-[#646A73] hover:text-[#1F2329]'
          }`}
        >
          导入题库
          {subTab === 'import' && (
            <span className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-[#3A8BFF]" />
          )}
        </button>
        <button
          onClick={() => setSubTab('manage')}
          className={`relative pb-3 text-[14.5px] font-medium transition ${
            subTab === 'manage' ? 'text-[#3A8BFF]' : 'text-[#646A73] hover:text-[#1F2329]'
          }`}
        >
          我的题库与备份 ({banks.length})
          {subTab === 'manage' && (
            <span className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-[#3A8BFF]" />
          )}
        </button>
      </div>

      {/* Banners */}
      {lastSummary && (
        <div className="flex items-center justify-between gap-3 border-b border-[#BBF7D0] bg-[#F0FDF4] px-5 py-3 text-[13.5px] text-[#15803D] sm:border-x sm:px-8">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              已导入至「<strong>{lastSummary.bankName}</strong>」：新增{' '}
              <strong>{lastSummary.added}</strong> 题
              {lastSummary.duplicates > 0 ? `，去重跳过 ${lastSummary.duplicates} 题` : ''}
              {lastSummary.invalid > 0 ? `，忽略无效 ${lastSummary.invalid} 行` : ''}
            </span>
          </div>
          <button onClick={() => setLastSummary(null)} className="text-[#16A34A] hover:opacity-75">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {parseError && (
        <div className="flex items-center justify-between gap-2 border-b border-[#FECACA] bg-[#FFF5F5] px-5 py-3 text-[13.5px] text-[#DC2626] sm:border-x sm:px-8">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{parseError}</span>
          </div>
          <button onClick={() => setParseError(null)} className="text-[#DC2626] hover:opacity-75">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {subTab === 'import' ? (
        <div className="bg-white px-5 py-5 sm:rounded-b-lg sm:border sm:border-t-0 sm:border-[#EBECEF] sm:px-8 sm:py-6">
          {/* Import Method + Quick Template Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'file', label: '上传文件' },
                  { id: 'paste', label: '粘贴文本' },
                  { id: 'manual', label: '手动加题' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    setImportMode(m.id);
                    if (m.id !== 'file') setParsedResult(null);
                    setParseError(null);
                  }}
                  className={`rounded-md px-3 py-1.5 text-[13px] font-medium transition ${
                    importMode === m.id
                      ? 'bg-[#EBF3FF] text-[#3A8BFF]'
                      : 'text-[#646A73] hover:bg-[#F4F5F7]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={downloadExcelTemplate}
                className="inline-flex items-center gap-1 rounded-md border border-[#E5E6EB] bg-white px-2.5 py-1.5 text-[12px] text-[#333333] transition hover:border-[#3A8BFF] hover:text-[#3A8BFF]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-[#16A34A]" />
                Excel 模板
              </button>
              <button
                type="button"
                onClick={downloadCsvTemplate}
                className="inline-flex items-center gap-1 rounded-md border border-[#E5E6EB] bg-white px-2.5 py-1.5 text-[12px] text-[#333333] transition hover:border-[#3A8BFF] hover:text-[#3A8BFF]"
              >
                <Download className="h-3.5 w-3.5 text-[#3A8BFF]" />
                CSV 模板
              </button>
              <button
                type="button"
                onClick={onLoadDemo}
                className="inline-flex items-center gap-1 rounded-md border border-[#E5E6EB] bg-white px-2.5 py-1.5 text-[12px] text-[#3A8BFF] transition hover:bg-[#F5F9FF]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                加载示例
              </button>
            </div>
          </div>

          {/* Mode 1: File Dropzone */}
          {importMode === 'file' && !parsedResult && (
            <div className="mt-5">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.tsv,.json,.txt,.md"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileSelected(f);
                  e.target.value = '';
                }}
              />
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleFileSelected(f);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-6 py-11 text-center transition ${
                  isDragging
                    ? 'border-[#3A8BFF] bg-[#F5F9FF]'
                    : 'border-[#CFD4DC] bg-[#FAFAFC] hover:border-[#3A8BFF] hover:bg-[#F8FBFF]'
                }`}
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EBF3FF] text-[#3A8BFF]">
                  <Upload className="h-5 w-5" />
                </div>
                <p className="mt-3 text-[15px] font-medium text-[#1F2329]">
                  点击选择文件，或将题库拖拽到此处
                </p>
                <p className="mt-1 text-[12.5px] text-[#8C95A4]">
                  支持 .xlsx / .xls / .csv / .tsv / .json / .txt / .md
                </p>
                <p className="mt-3 text-[12px] leading-relaxed text-[#646A73]">
                  标准分列表头：<code>题干</code>、<code>选项A</code>、<code>选项B</code>、
                  <code>选项C</code>、<code>选项D</code>、<code>正确答案</code>、<code>解析</code>
                  （<code>题型</code>列可选，自动识别单选/多选/判断/简答）
                </p>
              </div>
            </div>
          )}

          {/* Mode 2: Paste Plain Text */}
          {importMode === 'paste' && !parsedResult && (
            <div className="mt-5 space-y-3">
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={9}
                placeholder={TEXT_PASTE_PLACEHOLDER}
                className="w-full rounded-lg border border-[#DCDFE6] bg-[#FAFAFC] p-3.5 text-[14px] leading-relaxed text-[#222222] outline-none focus:border-[#3A8BFF] focus:bg-white"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handlePasteParse}
                  disabled={!pasteText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#3A8BFF] px-5 py-2.5 text-[14px] font-medium text-white transition hover:bg-[#2573EB] disabled:bg-[#D5E4FF]"
                >
                  <FileText className="h-4 w-4" />
                  识别并预览题目
                </button>
              </div>
            </div>
          )}

          {/* Mode 3: Manual Add */}
          {importMode === 'manual' && (
            <form onSubmit={handleManualAdd} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[12.5px] font-medium text-[#646A73]">题型</label>
                  <select
                    value={manualType}
                    onChange={(e) => {
                      setManualType(e.target.value as QuestionType);
                      setManualAnswer('');
                    }}
                    className="w-full rounded-md border border-[#DCDFE6] bg-white px-3 py-2 text-[14px] outline-none focus:border-[#3A8BFF]"
                  >
                    <option value="single">单选题</option>
                    <option value="multiple">多选题</option>
                    <option value="judge">判断题</option>
                    <option value="short">填空 / 简答题</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[12.5px] font-medium text-[#646A73]">
                    保存到题库
                  </label>
                  <select
                    value={manualBankId}
                    onChange={(e) => setManualBankId(e.target.value)}
                    className="w-full rounded-md border border-[#DCDFE6] bg-white px-3 py-2 text-[14px] outline-none focus:border-[#3A8BFF]"
                  >
                    {banks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                    <option value="new">+ 新建题库</option>
                  </select>
                </div>
              </div>

              {(!banks.some((b) => b.id === manualBankId) || manualBankId === 'new') && (
                <div>
                  <label className="mb-1 block text-[12.5px] font-medium text-[#646A73]">
                    新题库名称
                  </label>
                  <input
                    type="text"
                    value={manualNewBank}
                    onChange={(e) => setManualNewBank(e.target.value)}
                    className="w-full rounded-md border border-[#DCDFE6] px-3 py-2 text-[14px] outline-none focus:border-[#3A8BFF]"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[#646A73]">题干 *</label>
                <textarea
                  required
                  rows={3}
                  value={manualStem}
                  onChange={(e) => setManualStem(e.target.value)}
                  placeholder="输入题目内容..."
                  className="w-full rounded-md border border-[#DCDFE6] p-3 text-[14px] outline-none focus:border-[#3A8BFF]"
                />
              </div>

              {(manualType === 'single' || manualType === 'multiple') && (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(['A', 'B', 'C', 'D'] as const).map((k) => (
                    <div key={k} className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#C9CDD4] text-[13px] text-[#646A73]">
                        {k}
                      </span>
                      <input
                        type="text"
                        value={manualOpts[k]}
                        onChange={(e) =>
                          setManualOpts((prev) => ({ ...prev, [k]: e.target.value }))
                        }
                        placeholder={`选项 ${k} 内容`}
                        className="w-full rounded-md border border-[#DCDFE6] px-3 py-2 text-[13.5px] outline-none focus:border-[#3A8BFF]"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[#646A73]">
                  正确答案 *
                </label>
                {manualType === 'judge' ? (
                  <div className="flex gap-3">
                    {(['正确', '错误'] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setManualAnswer(v)}
                        className={`flex-1 rounded-md border py-2 text-[14px] font-medium transition ${
                          manualAnswer === v
                            ? 'border-[#3A8BFF] bg-[#EBF3FF] text-[#3A8BFF]'
                            : 'border-[#DCDFE6] bg-white text-[#646A73]'
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                ) : (
                  <input
                    required
                    type="text"
                    value={manualAnswer}
                    onChange={(e) => setManualAnswer(e.target.value)}
                    placeholder={
                      manualType === 'single'
                        ? '例如：A'
                        : manualType === 'multiple'
                          ? '例如：ABC'
                          : '输入参考答案'
                    }
                    className="w-full rounded-md border border-[#DCDFE6] px-3 py-2 text-[14px] outline-none focus:border-[#3A8BFF]"
                  />
                )}
              </div>

              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[#646A73]">
                  解析（可选）
                </label>
                <textarea
                  rows={2}
                  value={manualExplanation}
                  onChange={(e) => setManualExplanation(e.target.value)}
                  placeholder="输入题目解析..."
                  className="w-full rounded-md border border-[#DCDFE6] p-3 text-[14px] outline-none focus:border-[#3A8BFF]"
                />
              </div>

              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#3A8BFF] px-5 py-2.5 text-[14.5px] font-medium text-white transition hover:bg-[#2573EB] sm:w-auto"
              >
                <Plus className="h-4 w-4" />
                添加到题库
              </button>
            </form>
          )}

          {/* Backup File Restore Preview */}
          {parsedResult && parsedResult.kind === 'backup' && (
            <div className="mt-5 rounded-lg border border-[#BFDBFE] bg-[#F5F9FF] p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#1F2329]">
                    检测到完整备份：{parsedResult.fileName}
                  </h3>
                  <p className="mt-1 text-[13.5px] text-[#646A73]">
                    包含 {parsedResult.payload.banks.length} 个题库、
                    {parsedResult.payload.questions.length} 道题目及错题进度。
                  </p>
                </div>
                <button
                  onClick={() => setParsedResult(null)}
                  className="text-[#8C95A4] hover:text-[#1F2329]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                <button
                  onClick={() => {
                    onRestoreBackup(parsedResult.payload, 'merge');
                    setParsedResult(null);
                  }}
                  className="flex-1 rounded-lg bg-[#3A8BFF] px-4 py-2.5 text-[14px] font-medium text-white hover:bg-[#2573EB]"
                >
                  合并导入（保留现有题库）
                </button>
                <button
                  onClick={() => {
                    onRestoreBackup(parsedResult.payload, 'replace');
                    setParsedResult(null);
                  }}
                  className="flex-1 rounded-lg border border-[#FCA5A5] bg-white px-4 py-2.5 text-[14px] font-medium text-[#DC2626] hover:bg-[#FFF5F5]"
                >
                  完整恢复（覆盖当前数据）
                </button>
              </div>
            </div>
          )}

          {/* Table / Drafts Preview & Column Mapping */}
          {parsedResult && parsedResult.kind !== 'backup' && previewData && (
            <div className="mt-5 space-y-5 border-t border-[#F0F1F5] pt-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="h-4 w-1 rounded-[1px] bg-[#3A8BFF]" />
                    <h3 className="text-[15px] font-semibold text-[#1F2329]">
                      导入预览 · {parsedResult.fileName}
                    </h3>
                  </div>
                  <p className="mt-1 text-[12.5px] text-[#646A73]">
                    共识别 <strong className="text-[#1F2329]">{previewData.drafts.length}</strong>{' '}
                    道有效题
                    {duplicateEstimate > 0 ? (
                      <span className="text-[#D97706]"> · 预计自动去重 {duplicateEstimate} 题</span>
                    ) : null}
                    {previewData.invalidCount > 0 ? (
                      <span className="text-[#DC2626]">
                        {' '}
                        · 忽略 {previewData.invalidCount} 行无效数据
                      </span>
                    ) : null}
                  </p>
                </div>
                <button
                  onClick={() => {
                    setParsedResult(null);
                    setMapping(null);
                  }}
                  className="rounded-md border border-[#DCDFE6] px-3 py-1 text-[12.5px] text-[#646A73] hover:bg-[#F7F8FA]"
                >
                  重新选择
                </button>
              </div>

              {parsedResult.kind === 'table' && mapping && (
                <div className="rounded-lg border border-[#EBECEF] bg-[#FAFAFC] p-4">
                  <div className="mb-3 text-[12.5px] font-semibold text-[#333333]">
                    字段列映射（已自动识别，可按需微调）
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {(
                      [
                        { field: 'stem', label: '题干 *' },
                        { field: 'answer', label: '正确答案 *' },
                        { field: 'explanation', label: '解析' },
                        { field: 'type', label: '题型 (可选)' },
                        { field: 'optionA', label: '选项A' },
                        { field: 'optionB', label: '选项B' },
                        { field: 'optionC', label: '选项C' },
                        { field: 'optionD', label: '选项D' },
                      ] as { field: keyof ColumnMapping; label: string }[]
                    ).map(({ field, label }) => (
                      <div key={field}>
                        <label className="mb-1 block text-[11px] text-[#8C95A4]">{label}</label>
                        <select
                          value={mapping[field]}
                          onChange={(e) =>
                            setMapping((prev) =>
                              prev ? { ...prev, [field]: e.target.value } : prev
                            )
                          }
                          className="w-full rounded border border-[#DCDFE6] bg-white px-2 py-1.5 text-[12px] text-[#1F2329] outline-none focus:border-[#3A8BFF]"
                        >
                          <option value="">（无）</option>
                          {parsedResult.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[12.5px] font-medium text-[#646A73]">
                    导入目标题库
                  </label>
                  <select
                    value={targetBankId}
                    onChange={(e) => setTargetBankId(e.target.value)}
                    className="w-full rounded-md border border-[#DCDFE6] bg-white px-3 py-2 text-[13.5px] outline-none focus:border-[#3A8BFF]"
                  >
                    <option value="new">+ 创建为新题库</option>
                    {banks.map((b) => (
                      <option key={b.id} value={b.id}>
                        合并到：{b.name}
                      </option>
                    ))}
                  </select>
                </div>
                {targetBankId === 'new' && (
                  <div>
                    <label className="mb-1 block text-[12.5px] font-medium text-[#646A73]">
                      新题库名称
                    </label>
                    <input
                      type="text"
                      value={newBankName}
                      onChange={(e) => setNewBankName(e.target.value)}
                      placeholder="例如：传感器原理复习"
                      className="w-full rounded-md border border-[#DCDFE6] px-3 py-2 text-[13.5px] outline-none focus:border-[#3A8BFF]"
                    />
                  </div>
                )}
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-[#646A73]">
                <input
                  type="checkbox"
                  checked={dedupeAllBanks}
                  onChange={(e) => setDedupeAllBanks(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#3A8BFF]"
                />
                跨全部题库去重（不勾选则仅在目标题库与当前文件内去重）
              </label>

              {previewData.drafts.length > 0 && (
                <div className="divide-y divide-[#F0F1F5] rounded-lg border border-[#EBECEF]">
                  {previewData.drafts.slice(0, 4).map((d, idx) => (
                    <div key={idx} className="p-3.5 text-[13px]">
                      <div className="flex items-center gap-2">
                        <span className="h-3.5 w-[3px] shrink-0 rounded-[1px] bg-[#3A8BFF]" />
                        <span className="font-semibold text-[#1F2329]">
                          {idx + 1}.{QUESTION_TYPE_LABELS[d.type]}
                        </span>
                        <span className="truncate text-[#333333]">{d.stem}</span>
                      </div>
                      {d.options.length > 0 && d.type !== 'judge' && (
                        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 pl-3 text-[12px] text-[#646A73]">
                          {d.options.map((o) => (
                            <span key={o.key}>
                              {o.key}. {o.text}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="mt-1.5 pl-3 text-[12px] text-[#16A34A]">
                        答案：{d.answer}
                        {d.explanation ? (
                          <span className="ml-2 text-[#8C95A4]">
                            解析：{d.explanation.slice(0, 44)}
                            {d.explanation.length > 44 ? '...' : ''}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={previewData.drafts.length === 0}
                onClick={handleConfirmFileImport}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#3A8BFF] px-5 py-3 text-[14.5px] font-medium text-white transition hover:bg-[#2573EB] disabled:bg-[#D5E4FF]"
              >
                <FolderPlus className="h-4 w-4" />
                确认导入 {Math.max(0, previewData.drafts.length - duplicateEstimate)} 道新题
              </button>
            </div>
          )}
        </div>
      ) : (
        /* Manage Banks & Backup */
        <div className="divide-y-8 divide-[#F4F5F7] sm:divide-y sm:divide-[#EBECEF] sm:overflow-hidden sm:rounded-b-lg sm:border sm:border-t-0 sm:border-[#EBECEF]">
          {/* Backup Bar */}
          <div className="flex flex-col gap-3 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <div>
              <div className="flex items-center gap-2">
                <span className="h-4 w-1 rounded-[1px] bg-[#3A8BFF]" />
                <h3 className="text-[15px] font-semibold text-[#1F2329]">本地数据与跨设备备份</h3>
              </div>
              <p className="mt-1 text-[12.5px] text-[#8C95A4]">
                数据保存在当前浏览器本地；导出 JSON 备份后可在手机或电脑的「导入题库」中恢复。
              </p>
            </div>
            <button
              type="button"
              disabled={questions.length === 0}
              onClick={onExportBackup}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#3A8BFF] bg-[#F5F9FF] px-4 py-2 text-[13px] font-medium text-[#3A8BFF] transition hover:bg-[#EBF3FF] disabled:border-[#E5E6EB] disabled:bg-[#F9FAFB] disabled:text-[#A0A6B1]"
            >
              <HardDriveDownload className="h-4 w-4" />
              导出完整备份 (.json)
            </button>
          </div>

          {/* Bank List */}
          {banks.length === 0 ? (
            <div className="bg-white px-5 py-12 text-center text-[14px] text-[#8C95A4]">
              还没有导入题库，切换到「导入题库」开始添加吧。
            </div>
          ) : (
            banks.map((bank) => {
              const bankQs = questions.filter((q) => q.bankId === bank.id);
              const wrongCnt = bankQs.filter((q) => q.inWrongPool).length;
              const isInspecting = inspectBankId === bank.id;
              const isRenaming = renamingBankId === bank.id;

              return (
                <div key={bank.id} className="bg-white px-5 py-4 sm:px-8 sm:py-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      {isRenaming ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            className="w-full max-w-xs rounded border border-[#3A8BFF] px-2.5 py-1 text-[14px] outline-none"
                            autoFocus
                          />
                          <button
                            onClick={() => {
                              if (renameDraft.trim()) onRenameBank(bank.id, renameDraft.trim());
                              setRenamingBankId(null);
                            }}
                            className="rounded bg-[#3A8BFF] px-3 py-1 text-[12px] text-white"
                          >
                            保存
                          </button>
                          <button
                            onClick={() => setRenamingBankId(null)}
                            className="px-2 py-1 text-[12px] text-[#8C95A4]"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <h4 className="truncate text-[15.5px] font-semibold text-[#1F2329]">
                            {bank.name}
                          </h4>
                          <button
                            onClick={() => {
                              setRenamingBankId(bank.id);
                              setRenameDraft(bank.name);
                            }}
                            className="text-[12px] text-[#8C95A4] hover:text-[#3A8BFF]"
                          >
                            重命名
                          </button>
                        </div>
                      )}
                      <div className="mt-1 flex items-center gap-3 text-[12.5px] text-[#8C95A4]">
                        <span>共 {bankQs.length} 题</span>
                        <span className={wrongCnt > 0 ? 'text-[#F54A45]' : ''}>
                          错题 {wrongCnt} 题
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => onStartBankPractice(bank.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-[#3A8BFF] px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-[#2573EB]"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        开始刷题
                      </button>
                      <button
                        onClick={() => {
                          setInspectBankId(isInspecting ? null : bank.id);
                          setBankSearch('');
                        }}
                        className="rounded-md border border-[#DCDFE6] px-3 py-1.5 text-[13px] text-[#333333] hover:bg-[#F7F8FA]"
                      >
                        {isInspecting ? '收起题目' : '查看题目'}
                      </button>
                      <button
                        onClick={() => {
                          if (
                            window.confirm(
                              `确定删除题库「${bank.name}」及其全部 ${bankQs.length} 道题目吗？`
                            )
                          ) {
                            onDeleteBank(bank.id);
                            if (isInspecting) setInspectBankId(null);
                          }
                        }}
                        title="删除题库"
                        className="rounded-md border border-[#E5E6EB] p-1.5 text-[#8C95A4] transition hover:border-[#FCA5A5] hover:bg-[#FFF5F5] hover:text-[#F54A45]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {isInspecting && (
                    <div className="mt-4 space-y-3 border-t border-[#F0F1F5] pt-4">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#999999]" />
                        <input
                          type="text"
                          value={bankSearch}
                          onChange={(e) => setBankSearch(e.target.value)}
                          placeholder="搜索该题库中的题目..."
                          className="w-full rounded-md border border-[#E5E6EB] bg-[#F9FAFB] py-1.5 pl-8 pr-3 text-[12.5px] outline-none focus:border-[#3A8BFF] focus:bg-white"
                        />
                      </div>
                      <div className="max-h-80 divide-y divide-[#F0F1F5] overflow-y-auto rounded-lg border border-[#EBECEF]">
                        {inspectedQuestions.map((q, idx) => (
                          <div
                            key={q.id}
                            className="flex items-start justify-between gap-3 p-3 text-[13px]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 text-[12px]">
                                <span className="font-semibold text-[#3A8BFF]">
                                  {idx + 1}.{QUESTION_TYPE_LABELS[q.type]}
                                </span>
                                {q.inWrongPool && (
                                  <span className="rounded bg-[#FFF1F0] px-1.5 py-0.5 text-[11px] text-[#F54A45]">
                                    错题
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 whitespace-pre-wrap text-[#222222]">{q.stem}</p>
                              <p className="mt-1 text-[12px] text-[#16A34A]">答案：{q.answer}</p>
                            </div>
                            <button
                              onClick={() => onDeleteQuestion(q.id)}
                              title="删除此题"
                              className="shrink-0 p-1 text-[#8C95A4] hover:text-[#F54A45]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                        {inspectedQuestions.length === 0 && (
                          <p className="py-4 text-center text-[12.5px] text-[#999999]">
                            没有匹配的题目
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* Clear All Footer */}
          {questions.length > 0 && (
            <div className="bg-white px-5 py-3.5 sm:px-8">
              {!confirmClearAll ? (
                <div className="flex items-center justify-between text-[12.5px]">
                  <span className="text-[#8C95A4]">如需重置，可清空全部本地题库与错题记录</span>
                  <button
                    onClick={() => setConfirmClearAll(true)}
                    className="text-[#F54A45] hover:underline"
                  >
                    清空全部数据
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                  <span className="font-medium text-[#DC2626]">
                    确认永久清空全部 {banks.length} 个题库、{questions.length} 道题目？
                  </span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setConfirmClearAll(false)}
                      className="rounded border border-[#DCDFE6] px-3 py-1 text-[#646A73]"
                    >
                      取消
                    </button>
                    <button
                      onClick={() => {
                        onClearAll();
                        setConfirmClearAll(false);
                      }}
                      className="rounded bg-[#F54A45] px-3 py-1 text-white"
                    >
                      确认清空
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
