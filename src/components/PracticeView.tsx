import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  RotateCcw,
  Shuffle,
  Sparkles,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  QUESTION_TYPE_LABELS,
  type AppSettings,
  type Question,
  type QuestionBank,
  type QuestionType,
} from '../types';
import {
  isObjectiveCorrect,
  normalizeChoiceAnswer,
  shuffleArray,
} from '../utils/questionUtils';

export type PracticeMode = 'all' | 'wrong';

interface PracticeViewProps {
  banks: QuestionBank[];
  questions: Question[];
  settings: AppSettings;
  mode: PracticeMode;
  selectedBankId: string;
  onModeChange: (mode: PracticeMode) => void;
  onBankChange: (bankId: string) => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onRecordAnswer: (questionId: string, isCorrect: boolean) => void;
  onMarkMastered: (questionId: string) => void;
  onGoImport: () => void;
  onLoadDemo: () => void;
}

type TypeFilter = 'all' | QuestionType;

function formatTimer(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export const PracticeView: React.FC<PracticeViewProps> = ({
  banks,
  questions,
  settings,
  mode,
  selectedBankId,
  onModeChange,
  onBankChange,
  onUpdateSettings,
  onRecordAnswer,
  onMarkMastered,
  onGoImport,
  onLoadDemo,
}) => {
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');

  // Deck state
  const [deckIds, setDeckIds] = useState<string[]>([]);
  const [deckIndex, setDeckIndex] = useState(0);
  const [roundDone, setRoundDone] = useState(false);
  const [roundRecords, setRoundRecords] = useState<Record<string, 'correct' | 'wrong'>>({});
  const [showAnswerSheet, setShowAnswerSheet] = useState(false);

  // Elapsed timer
  const [elapsedSec, setElapsedSec] = useState(0);

  // Per-question UI state
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [shortInput, setShortInput] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [selfGraded, setSelfGraded] = useState<boolean | null>(null);
  const [lastResultCorrect, setLastResultCorrect] = useState<boolean | null>(null);
  const [justMastered, setJustMastered] = useState(false);

  const questionMap = useMemo(() => {
    const map = new Map<string, Question>();
    for (const q of questions) map.set(q.id, q);
    return map;
  }, [questions]);

  const bankNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of banks) map.set(b.id, b.name);
    return map;
  }, [banks]);

  const scopedQuestions = useMemo(
    () =>
      questions.filter((q) => (selectedBankId === 'all' ? true : q.bankId === selectedBankId)),
    [questions, selectedBankId]
  );

  const wrongPoolCount = useMemo(
    () => scopedQuestions.filter((q) => q.inWrongPool).length,
    [scopedQuestions]
  );

  const eligibleQuestions = useMemo(
    () =>
      scopedQuestions.filter((q) => {
        if (mode === 'wrong' && !q.inWrongPool) return false;
        if (typeFilter !== 'all' && q.type !== typeFilter) return false;
        return true;
      }),
    [scopedQuestions, mode, typeFilter]
  );

  const resetAnswerState = useCallback(() => {
    setSelectedKeys([]);
    setShortInput('');
    setSubmitted(false);
    setSelfGraded(null);
    setLastResultCorrect(null);
    setJustMastered(false);
  }, []);

  const buildFreshDeck = useCallback(
    (pool: Question[]) => {
      const shuffled = shuffleArray(pool.map((q) => q.id));
      setDeckIds(shuffled);
      setDeckIndex(0);
      setRoundDone(false);
      setRoundRecords({});
      setElapsedSec(0);
      resetAnswerState();
    },
    [resetAnswerState]
  );

  // Rebuild deck when filter / mode / bank changes
  const filterKey = `${mode}__${selectedBankId}__${typeFilter}`;
  const prevFilterKeyRef = useRef<string>('');
  useEffect(() => {
    if (prevFilterKeyRef.current !== filterKey) {
      prevFilterKeyRef.current = filterKey;
      buildFreshDeck(eligibleQuestions);
    }
  }, [filterKey, eligibleQuestions, buildFreshDeck]);

  // Initialize deck when questions load into an empty deck
  useEffect(() => {
    if (deckIds.length === 0 && eligibleQuestions.length > 0 && !roundDone) {
      buildFreshDeck(eligibleQuestions);
    }
  }, [deckIds.length, eligibleQuestions, roundDone, buildFreshDeck]);

  // Live exam timer
  useEffect(() => {
    if (eligibleQuestions.length === 0 || roundDone) return;
    const timer = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [eligibleQuestions.length, roundDone]);

  const currentQuestionId = deckIds[deckIndex];
  const currentQuestion = currentQuestionId ? questionMap.get(currentQuestionId) : undefined;

  useEffect(() => {
    if (deckIds.length > 0 && !currentQuestion && !roundDone) {
      buildFreshDeck(eligibleQuestions);
    }
  }, [deckIds.length, currentQuestion, roundDone, eligibleQuestions, buildFreshDeck]);

  const answeredCount = Object.keys(roundRecords).length;
  const correctCount = Object.values(roundRecords).filter((v) => v === 'correct').length;

  const handleSubmitObjective = useCallback(
    (keysToGrade?: string[]) => {
      if (!currentQuestion || submitted) return;
      const finalKeys = keysToGrade ?? selectedKeys;
      if (currentQuestion.type === 'short') {
        setSubmitted(true);
        return;
      }
      if (finalKeys.length === 0) return;

      const correct = isObjectiveCorrect(currentQuestion, finalKeys);
      setSubmitted(true);
      setLastResultCorrect(correct);
      setRoundRecords((prev) => ({
        ...prev,
        [currentQuestion.id]: correct ? 'correct' : 'wrong',
      }));
      onRecordAnswer(currentQuestion.id, correct);
    },
    [currentQuestion, submitted, selectedKeys, onRecordAnswer]
  );

  const handleSelectOption = useCallback(
    (keyOrValue: string) => {
      if (!currentQuestion || submitted) return;
      if (currentQuestion.type === 'single' || currentQuestion.type === 'judge') {
        const next = [keyOrValue];
        setSelectedKeys(next);
        if (settings.instantSubmitSingle) {
          handleSubmitObjective(next);
        }
      } else if (currentQuestion.type === 'multiple') {
        setSelectedKeys((prev) =>
          prev.includes(keyOrValue)
            ? prev.filter((k) => k !== keyOrValue)
            : [...prev, keyOrValue].sort()
        );
      }
    },
    [currentQuestion, submitted, settings.instantSubmitSingle, handleSubmitObjective]
  );

  const handleSelfGrade = useCallback(
    (isCorrect: boolean) => {
      if (!currentQuestion || selfGraded !== null) return;
      setSelfGraded(isCorrect);
      setLastResultCorrect(isCorrect);
      setRoundRecords((prev) => ({
        ...prev,
        [currentQuestion.id]: isCorrect ? 'correct' : 'wrong',
      }));
      onRecordAnswer(currentQuestion.id, isCorrect);
    },
    [currentQuestion, selfGraded, onRecordAnswer]
  );

  const handleNext = useCallback(() => {
    const eligibleSet = new Set(eligibleQuestions.map((q) => q.id));
    let nextIdx = deckIndex + 1;
    while (nextIdx < deckIds.length && !eligibleSet.has(deckIds[nextIdx])) {
      nextIdx++;
    }

    if (nextIdx >= deckIds.length) {
      setRoundDone(true);
      resetAnswerState();
    } else {
      setDeckIndex(nextIdx);
      resetAnswerState();
    }
  }, [deckIndex, deckIds, eligibleQuestions, resetAnswerState]);

  const handleJumpToIndex = useCallback(
    (idx: number) => {
      setDeckIndex(idx);
      setRoundDone(false);
      resetAnswerState();
      setShowAnswerSheet(false);
    },
    [resetAnswerState]
  );

  const handleMarkMasteredClick = useCallback(() => {
    if (!currentQuestion) return;
    onMarkMastered(currentQuestion.id);
    setJustMastered(true);
  }, [currentQuestion, onMarkMastered]);

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!currentQuestion || roundDone || showAnswerSheet) return;

      const key = e.key.toUpperCase();
      if (!submitted) {
        if (currentQuestion.type === 'judge') {
          if (key === '1' || key === 'T' || key === 'A') handleSelectOption('正确');
          if (key === '2' || key === 'F' || key === 'B') handleSelectOption('错误');
        } else if (currentQuestion.type === 'single' || currentQuestion.type === 'multiple') {
          const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
          const digitIdx = ['1', '2', '3', '4', '5', '6'].indexOf(key);
          const targetKey = digitIdx >= 0 ? letters[digitIdx] : letters.includes(key) ? key : null;
          if (targetKey && currentQuestion.options.some((o) => o.key === targetKey)) {
            handleSelectOption(targetKey);
          }
        }
        if (e.key === 'Enter') {
          if (currentQuestion.type === 'short' || selectedKeys.length > 0) {
            e.preventDefault();
            handleSubmitObjective();
          }
        }
      } else if (e.key === 'Enter') {
        if (currentQuestion.type !== 'short' || selfGraded !== null) {
          e.preventDefault();
          handleNext();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentQuestion,
    roundDone,
    showAnswerSheet,
    submitted,
    selectedKeys.length,
    selfGraded,
    handleSelectOption,
    handleSubmitObjective,
    handleNext,
  ]);

  // Empty state: no questions at all
  if (questions.length === 0) {
    return (
      <div className="bg-white px-6 py-14 text-center sm:rounded-lg sm:border sm:border-[#EBECEF] sm:px-12 sm:py-16">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-[#EBF3FF] text-[#3A8BFF]">
          <Upload className="h-6 w-6" />
        </div>
        <h2 className="text-[19px] font-semibold text-[#1F2329]">还没有导入题库</h2>
        <p className="mx-auto mt-2.5 max-w-md text-[14px] leading-relaxed text-[#646A73]">
          支持导入 Excel、CSV、JSON 或文本题库，自动识别单选、多选、判断与简答题，所有数据与错题记录保存在本地。
        </p>
        <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <button
            onClick={onGoImport}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#3A8BFF] px-6 py-3 text-[14px] font-medium text-white transition hover:bg-[#2573EB] sm:w-auto"
          >
            <Upload className="h-4 w-4" />
            导入我的题库
          </button>
          <button
            onClick={onLoadDemo}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#DCDFE6] bg-white px-6 py-3 text-[14px] font-medium text-[#333333] transition hover:bg-[#F7F8FA] sm:w-auto"
          >
            <Sparkles className="h-4 w-4 text-[#3A8BFF]" />
            加载示例题库体验
          </button>
        </div>
      </div>
    );
  }

  const accuracy = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : null;

  return (
    <div className="pb-20 sm:pb-8">
      {/* Top Status Strip (Matches Screenshot 2: 答题计时 + 答题卡) */}
      <div className="border-b border-[#F0F1F5] bg-white px-4 py-3 sm:rounded-t-lg sm:border sm:border-b-[#F0F1F5] sm:px-8">
        <div className="relative flex items-center justify-between">
          {/* Left: Mode Switcher */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => onModeChange('all')}
              className={`rounded-md px-2.5 py-1 text-[13px] font-medium transition ${
                mode === 'all'
                  ? 'bg-[#EBF3FF] text-[#3A8BFF]'
                  : 'text-[#646A73] hover:bg-[#F4F5F7]'
              }`}
            >
              全部随机
            </button>
            <button
              onClick={() => onModeChange('wrong')}
              className={`rounded-md px-2.5 py-1 text-[13px] font-medium transition ${
                mode === 'wrong'
                  ? 'bg-[#FFF1F0] text-[#F54A45]'
                  : 'text-[#646A73] hover:bg-[#F4F5F7]'
              }`}
            >
              只刷错题
              <span className="ml-1 text-[12px]">({wrongPoolCount})</span>
            </button>
          </div>

          {/* Center: Exam Timer */}
          <div className="hidden text-[14px] text-[#333333] sm:block">
            <span className="text-[#646A73]">答题计时 </span>
            <span className="font-mono font-medium tracking-wide text-[#1F2329]">
              {formatTimer(elapsedSec)}
            </span>
          </div>

          {/* Right: Answer Sheet Button (答题卡 0/260) */}
          <button
            type="button"
            onClick={() => setShowAnswerSheet(true)}
            className="flex flex-col items-end leading-tight text-[#3A8BFF] transition hover:opacity-80"
          >
            <span className="text-[14px] font-medium">答题卡</span>
            <span className="text-[11px] text-[#5B9BFF]">
              ({answeredCount}/{deckIds.length})
            </span>
          </button>
        </div>

        {/* Mobile Timer + Filter Controls Row */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#F4F5F7] pt-2.5 text-[12px]">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedBankId}
              onChange={(e) => onBankChange(e.target.value)}
              aria-label="选择题库"
              className="max-w-[150px] truncate rounded-md border border-[#E5E6EB] bg-[#F9FAFB] px-2.5 py-1 text-[12px] text-[#333333] outline-none focus:border-[#3A8BFF] sm:max-w-[210px]"
            >
              <option value="all">全部题库 ({questions.length})</option>
              {banks.map((b) => {
                const cnt = questions.filter((q) => q.bankId === b.id).length;
                return (
                  <option key={b.id} value={b.id}>
                    {b.name} ({cnt})
                  </option>
                );
              })}
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
              aria-label="筛选题型"
              className="rounded-md border border-[#E5E6EB] bg-[#F9FAFB] px-2.5 py-1 text-[12px] text-[#333333] outline-none focus:border-[#3A8BFF]"
            >
              <option value="all">全部题型</option>
              <option value="single">单选题</option>
              <option value="multiple">多选题</option>
              <option value="judge">判断题</option>
              <option value="short">填空/简答</option>
            </select>
          </div>

          <div className="flex items-center gap-3 text-[#8C95A4]">
            <span className="font-mono text-[#333333] sm:hidden">
              {formatTimer(elapsedSec)}
            </span>
            <label className="flex cursor-pointer items-center gap-1 select-none text-[#646A73]">
              <input
                type="checkbox"
                checked={settings.instantSubmitSingle}
                onChange={(e) =>
                  onUpdateSettings({ instantSubmitSingle: e.target.checked })
                }
                className="h-3.5 w-3.5 rounded accent-[#3A8BFF]"
              />
              <span>单选即判</span>
            </label>
            <button
              type="button"
              onClick={() => buildFreshDeck(eligibleQuestions)}
              title="重新随机洗牌"
              className="inline-flex items-center gap-1 text-[#646A73] transition hover:text-[#3A8BFF]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">重洗</span>
            </button>
          </div>
        </div>
      </div>

      {/* Subtle 8px section gap matching mobile exam-app aesthetic */}
      <div className="h-2 bg-[#F4F5F7] sm:hidden" />

      {/* Main Question Sheet */}
      {eligibleQuestions.length === 0 ? (
        <div className="bg-white px-6 py-14 text-center sm:rounded-b-lg sm:border sm:border-t-0 sm:border-[#EBECEF]">
          {mode === 'wrong' && wrongPoolCount === 0 ? (
            <>
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#ECFDF5] text-[#16A34A]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h3 className="text-[17px] font-semibold text-[#1F2329]">错题池已清空</h3>
              <p className="mt-2 text-[14px] text-[#8C95A4]">
                当前没有待攻克的错题，可以切回全部随机继续刷题。
              </p>
              <button
                onClick={() => onModeChange('all')}
                className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#3A8BFF] px-5 py-2.5 text-[14px] font-medium text-white transition hover:bg-[#2573EB]"
              >
                <Shuffle className="h-4 w-4" />
                切回全部随机
              </button>
            </>
          ) : (
            <>
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#F4F5F7] text-[#8C95A4]">
                <AlertCircle className="h-6 w-6" />
              </div>
              <h3 className="text-[16px] font-semibold text-[#1F2329]">当前筛选下暂无题目</h3>
              <button
                onClick={() => setTypeFilter('all')}
                className="mt-4 rounded-lg border border-[#DCDFE6] px-4 py-2 text-[13px] text-[#333333] hover:bg-[#F7F8FA]"
              >
                查看全部题型
              </button>
            </>
          )}
        </div>
      ) : roundDone ? (
        <div className="bg-white px-6 py-14 text-center sm:rounded-b-lg sm:border sm:border-t-0 sm:border-[#EBECEF]">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#EBF3FF] text-[#3A8BFF]">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h3 className="text-[18px] font-semibold text-[#1F2329]">
            本轮{mode === 'wrong' ? '错题复习' : '随机刷题'}已完成
          </h3>
          <p className="mt-2 text-[14px] text-[#646A73]">
            用时 {formatTimer(elapsedSec)} · 作答 {answeredCount} 题 · 答对{' '}
            <span className="font-semibold text-[#16A34A]">{correctCount}</span> 题
            {accuracy !== null ? `（正确率 ${accuracy}%）` : ''}
          </p>
          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <button
              onClick={() => buildFreshDeck(eligibleQuestions)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#3A8BFF] px-6 py-2.5 text-[14px] font-medium text-white transition hover:bg-[#2573EB] sm:w-auto"
            >
              <Shuffle className="h-4 w-4" />
              再来一轮随机
            </button>
            {mode === 'all' && wrongPoolCount > 0 && (
              <button
                onClick={() => onModeChange('wrong')}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#FCA5A5] bg-[#FFF5F5] px-6 py-2.5 text-[14px] font-medium text-[#DC2626] transition hover:bg-[#FEE2E2] sm:w-auto"
              >
                去刷错题 ({wrongPoolCount} 题)
              </button>
            )}
          </div>
        </div>
      ) : currentQuestion ? (
        <div className="bg-white px-5 py-6 sm:rounded-b-lg sm:border sm:border-t-0 sm:border-[#EBECEF] sm:px-9 sm:py-8">
          {/* Signature Question Title Row: | 1.单选题 (meta) */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="h-[18px] w-[4px] shrink-0 rounded-[1px] bg-[#3A8BFF]" />
              <h2 className="text-[17px] font-semibold tracking-tight text-[#1F2329] sm:text-[18px]">
                {deckIndex + 1}.{QUESTION_TYPE_LABELS[currentQuestion.type]}
              </h2>
              <span className="text-[13px] text-[#999999]">
                ({currentQuestion.inWrongPool
                  ? `错题池 · 错${currentQuestion.wrongCount}次`
                  : bankNameMap.get(currentQuestion.bankId) ?? '随机题库'})
              </span>
            </div>

            <button
              type="button"
              onClick={handleNext}
              className="shrink-0 text-[13px] text-[#8C95A4] transition hover:text-[#3A8BFF]"
            >
              跳过
            </button>
          </div>

          {/* Question Stem */}
          <p className="mt-4 whitespace-pre-wrap text-[15.5px] leading-[1.75] text-[#222222] sm:text-[16px]">
            {currentQuestion.stem}
          </p>

          {/* Answer Options — Clean Borderless Circular-Letter Style */}
          <div className="mt-6">
            {(currentQuestion.type === 'single' || currentQuestion.type === 'multiple') && (
              <div className="space-y-3.5">
                {currentQuestion.options.map((opt) => {
                  const isSelected = selectedKeys.includes(opt.key);
                  const stdAnswer = normalizeChoiceAnswer(currentQuestion.answer);
                  const isCorrectOpt = stdAnswer.includes(opt.key);

                  let circleClass = 'border-[#C9CDD4] bg-white text-[#646A73]';
                  let textClass = 'text-[#333333]';
                  let rowBg = 'hover:bg-[#F7F9FC]';

                  if (!submitted && isSelected) {
                    circleClass = 'border-[#3A8BFF] bg-[#3A8BFF] text-white font-medium';
                    textClass = 'text-[#1D6BFF] font-medium';
                    rowBg = 'bg-[#F5F9FF]';
                  } else if (submitted) {
                    rowBg = '';
                    if (isCorrectOpt && isSelected) {
                      circleClass = 'border-[#16A34A] bg-[#16A34A] text-white font-medium';
                      textClass = 'text-[#15803D] font-medium';
                    } else if (isCorrectOpt && !isSelected) {
                      circleClass = 'border-[#16A34A] border-dashed bg-[#F0FDF4] text-[#16A34A] font-medium';
                      textClass = 'text-[#15803D]';
                    } else if (!isCorrectOpt && isSelected) {
                      circleClass = 'border-[#F54A45] bg-[#F54A45] text-white font-medium';
                      textClass = 'text-[#DC2626]';
                    } else {
                      circleClass = 'border-[#E2E4E9] bg-white text-[#A0A6B1]';
                      textClass = 'text-[#8C95A4]';
                    }
                  }

                  return (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={submitted}
                      onClick={() => handleSelectOption(opt.key)}
                      className={`-mx-2 flex w-[calc(100%+1rem)] items-start gap-3.5 rounded-lg px-2 py-2 text-left transition disabled:cursor-default ${rowBg}`}
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center border text-[15px] transition ${
                          currentQuestion.type === 'multiple' ? 'rounded-[10px]' : 'rounded-full'
                        } ${circleClass}`}
                      >
                        {submitted && isCorrectOpt && isSelected ? (
                          <Check className="h-4 w-4 stroke-[2.5]" />
                        ) : submitted && !isCorrectOpt && isSelected ? (
                          <X className="h-4 w-4 stroke-[2.5]" />
                        ) : (
                          opt.key
                        )}
                      </span>
                      <span
                        className={`flex-1 whitespace-pre-wrap pt-1.5 text-[15px] leading-[1.6] ${textClass}`}
                      >
                        {opt.text}
                      </span>
                    </button>
                  );
                })}
                {currentQuestion.type === 'multiple' && !submitted && (
                  <p className="pt-1 text-[12px] text-[#999999]">多选题：可选择多个选项后提交</p>
                )}
              </div>
            )}

            {currentQuestion.type === 'judge' && (
              <div className="space-y-3.5">
                {(['正确', '错误'] as const).map((val, idx) => {
                  const letter = idx === 0 ? 'A' : 'B';
                  const isSelected = selectedKeys.includes(val);
                  const isCorrectOpt = currentQuestion.answer === val;

                  let circleClass = 'border-[#C9CDD4] bg-white text-[#646A73]';
                  let textClass = 'text-[#333333]';
                  let rowBg = 'hover:bg-[#F7F9FC]';

                  if (!submitted && isSelected) {
                    circleClass = 'border-[#3A8BFF] bg-[#3A8BFF] text-white font-medium';
                    textClass = 'text-[#1D6BFF] font-medium';
                    rowBg = 'bg-[#F5F9FF]';
                  } else if (submitted) {
                    rowBg = '';
                    if (isCorrectOpt) {
                      circleClass = 'border-[#16A34A] bg-[#16A34A] text-white font-medium';
                      textClass = 'text-[#15803D] font-medium';
                    } else if (isSelected && !isCorrectOpt) {
                      circleClass = 'border-[#F54A45] bg-[#F54A45] text-white font-medium';
                      textClass = 'text-[#DC2626]';
                    } else {
                      circleClass = 'border-[#E2E4E9] bg-white text-[#A0A6B1]';
                      textClass = 'text-[#8C95A4]';
                    }
                  }

                  return (
                    <button
                      key={val}
                      type="button"
                      disabled={submitted}
                      onClick={() => handleSelectOption(val)}
                      className={`-mx-2 flex w-[calc(100%+1rem)] items-center gap-3.5 rounded-lg px-2 py-2 text-left transition disabled:cursor-default ${rowBg}`}
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-[15px] transition ${circleClass}`}
                      >
                        {submitted && isCorrectOpt ? (
                          <Check className="h-4 w-4 stroke-[2.5]" />
                        ) : submitted && isSelected && !isCorrectOpt ? (
                          <X className="h-4 w-4 stroke-[2.5]" />
                        ) : (
                          letter
                        )}
                      </span>
                      <span className={`text-[15px] ${textClass}`}>{val}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {currentQuestion.type === 'short' && (
              <div>
                <textarea
                  value={shortInput}
                  onChange={(e) => setShortInput(e.target.value)}
                  disabled={submitted}
                  rows={4}
                  placeholder="在此输入你的作答要点（也可留空直接查看参考答案并自评）..."
                  className="w-full resize-none rounded-lg border border-[#DCDFE6] bg-[#FAFAFC] p-3.5 text-[14.5px] leading-relaxed text-[#222222] outline-none transition focus:border-[#3A8BFF] focus:bg-white disabled:opacity-75"
                />
              </div>
            )}
          </div>

          {/* Pre-submit Action Bar */}
          {!submitted && (
            <div className="mt-8 flex items-center justify-between gap-3 border-t border-[#F0F1F5] pt-5">
              <span className="hidden text-[12px] text-[#999999] sm:inline">
                快捷键：A-D / 1-4 选择 · Enter 提交
              </span>
              <button
                type="button"
                onClick={() => handleSubmitObjective()}
                disabled={currentQuestion.type !== 'short' && selectedKeys.length === 0}
                className="w-full rounded-lg bg-[#3A8BFF] px-7 py-3 text-[15px] font-medium text-white transition hover:bg-[#2573EB] active:scale-[0.995] disabled:cursor-not-allowed disabled:bg-[#D5E4FF] disabled:text-white sm:w-auto"
              >
                {currentQuestion.type === 'short' ? '查看参考答案' : '提交答案'}
              </button>
            </div>
          )}

          {/* Post-Submission Analysis Section */}
          {submitted && (
            <div className="mt-7 space-y-5 border-t border-[#F0F1F5] pt-6">
              {/* Self-grading controls for short answer */}
              {currentQuestion.type === 'short' && selfGraded === null && (
                <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-4">
                  <div className="text-[14px] font-medium text-[#92400E]">
                    请对照下方参考答案自评本次作答结果：
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => handleSelfGrade(true)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#16A34A] px-4 py-2.5 text-[14px] font-medium text-white transition hover:bg-[#15803D]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      我答对了
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelfGrade(false)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#F54A45] px-4 py-2.5 text-[14px] font-medium text-white transition hover:bg-[#DC2626]"
                    >
                      <XCircle className="h-4 w-4" />
                      答错了（加错题）
                    </button>
                  </div>
                </div>
              )}

              {/* Clean Result Summary Line */}
              {lastResultCorrect !== null && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    className={`flex items-center gap-2 text-[15px] font-semibold ${
                      lastResultCorrect ? 'text-[#16A34A]' : 'text-[#F54A45]'
                    }`}
                  >
                    {lastResultCorrect ? (
                      <>
                        <CheckCircle2 className="h-5 w-5" />
                        回答正确
                      </>
                    ) : (
                      <>
                        <XCircle className="h-5 w-5" />
                        回答错误
                      </>
                    )}
                  </div>
                  {!lastResultCorrect && (
                    <span className="rounded bg-[#FFF1F0] px-2 py-0.5 text-[12px] font-medium text-[#F54A45]">
                      已自动加入错题池
                    </span>
                  )}
                </div>
              )}

              {/* Answer & Explanation Block (Clean Flat Paper Style) */}
              <div className="rounded-lg bg-[#F8F9FB] px-4 py-4 sm:px-5">
                <div className="flex flex-wrap items-baseline gap-2 text-[14.5px]">
                  <span className="font-medium text-[#646A73]">正确答案：</span>
                  <span className="whitespace-pre-wrap font-semibold text-[#16A34A]">
                    {currentQuestion.answer}
                  </span>
                </div>
                <div className="mt-3.5 border-t border-[#EBECEF] pt-3.5">
                  <div className="flex items-center gap-2 text-[14px] font-semibold text-[#1F2329]">
                    <span className="h-3.5 w-[3px] rounded-[1px] bg-[#3A8BFF]" />
                    题目解析
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-[14px] leading-[1.75] text-[#4E5969]">
                    {currentQuestion.explanation || '暂无解析'}
                  </p>
                </div>
              </div>

              {/* Next / Mark Mastered Bar */}
              {(currentQuestion.type !== 'short' || selfGraded !== null) && (
                <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
                  {currentQuestion.inWrongPool && !justMastered && (
                    <button
                      type="button"
                      onClick={handleMarkMasteredClick}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#86EFAC] bg-[#F0FDF4] px-5 py-2.5 text-[14px] font-medium text-[#15803D] transition hover:bg-[#DCFCE7]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      标记已掌握（移出错题池）
                    </button>
                  )}
                  {justMastered && (
                    <span className="inline-flex items-center justify-center gap-1 px-3 py-2 text-[13px] font-medium text-[#16A34A]">
                      <Check className="h-4 w-4" />
                      已移出错题池
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleNext}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#3A8BFF] px-7 py-3 text-[15px] font-medium text-white transition hover:bg-[#2573EB] active:scale-[0.995]"
                  >
                    下一题
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}

      {/* Answer Sheet Modal / Drawer (答题卡) */}
      {showAnswerSheet && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 sm:items-center"
          onClick={() => setShowAnswerSheet(false)}
        >
          <div
            className="max-h-[75vh] w-full max-w-lg overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#F0F1F5] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <span className="h-4 w-1 rounded-[1px] bg-[#3A8BFF]" />
                <span className="text-[15px] font-semibold text-[#1F2329]">
                  本轮答题卡 ({answeredCount}/{deckIds.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAnswerSheet(false)}
                className="rounded-md p-1 text-[#8C95A4] hover:bg-[#F4F5F7] hover:text-[#1F2329]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex items-center gap-4 border-b border-[#F4F5F7] px-5 py-2.5 text-[12px] text-[#646A73]">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#16A34A]" /> 答对 {correctCount}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#F54A45]" /> 答错{' '}
                {answeredCount - correctCount}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border border-[#C9CDD4]" /> 未做{' '}
                {Math.max(0, deckIds.length - answeredCount)}
              </span>
            </div>

            <div className="grid max-h-[52vh] grid-cols-6 gap-3 overflow-y-auto p-5 sm:grid-cols-8">
              {deckIds.map((id, idx) => {
                const status = roundRecords[id];
                const isCurrent = idx === deckIndex && !roundDone;
                let cls = 'border-[#D9DCE3] bg-white text-[#646A73] hover:border-[#3A8BFF]';
                if (status === 'correct') {
                  cls = 'border-[#16A34A] bg-[#ECFDF5] text-[#15803D] font-medium';
                } else if (status === 'wrong') {
                  cls = 'border-[#F54A45] bg-[#FFF1F0] text-[#DC2626] font-medium';
                }
                if (isCurrent) {
                  cls = 'border-[#3A8BFF] bg-[#3A8BFF] text-white font-semibold';
                }
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleJumpToIndex(idx)}
                    className={`flex h-10 w-10 items-center justify-center rounded-full border text-[13px] transition ${cls}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
