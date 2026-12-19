import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  Clock,
  FileCheck2,
  History,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  QUESTION_TYPE_LABELS,
  type AppSettings,
  type Question,
  type QuestionBank,
  type QuestionType,
  type StudySession,
} from '../types';
import { formatRelativeTime } from '../utils/questionUtils';

export type StartMode = 'practice' | 'wrong';

interface PracticeHubProps {
  banks: QuestionBank[];
  questions: Question[];
  sessions: StudySession[];
  settings: AppSettings;
  defaultBankId: string;
  defaultMode: StartMode;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onStartPractice: (params: {
    mode: StartMode;
    bankId: string;
    typeFilter: 'all' | QuestionType;
  }) => void;
  onStartMockExam: () => void;
  onResumeSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onGoImport: () => void;
  onLoadDemo: () => void;
}

function formatDurationShort(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m === 0) return `${s}秒`;
  return `${m}分${String(s).padStart(2, '0')}秒`;
}

function formatCountdown(remainingSec: number): string {
  const safe = Math.max(0, remainingSec);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const PracticeHub: React.FC<PracticeHubProps> = ({
  banks,
  questions,
  sessions,
  settings,
  defaultBankId,
  defaultMode,
  onUpdateSettings,
  onStartPractice,
  onStartMockExam,
  onResumeSession,
  onDeleteSession,
  onGoImport,
  onLoadDemo,
}) => {
  const [bankId, setBankId] = useState<string>(defaultBankId);
  const [mode, setMode] = useState<StartMode>(defaultMode);
  const [typeFilter, setTypeFilter] = useState<'all' | QuestionType>('all');

  const validBankId = useMemo(() => {
    if (bankId === 'all') return 'all';
    return banks.some((b) => b.id === bankId) ? bankId : 'all';
  }, [bankId, banks]);

  const scopedQuestions = useMemo(
    () =>
      questions.filter((q) => (validBankId === 'all' ? true : q.bankId === validBankId)),
    [questions, validBankId]
  );

  const wrongPoolCount = useMemo(
    () => scopedQuestions.filter((q) => q.inWrongPool).length,
    [scopedQuestions]
  );

  const totalWrongAll = useMemo(
    () => questions.filter((q) => q.inWrongPool).length,
    [questions]
  );

  const totalAttempts = useMemo(
    () => questions.reduce((sum, q) => sum + q.attemptCount, 0),
    [questions]
  );

  const matchingCount = useMemo(
    () =>
      scopedQuestions.filter((q) => {
        if (mode === 'wrong' && !q.inWrongPool) return false;
        if (typeFilter !== 'all' && q.type !== typeFilter) return false;
        return true;
      }).length,
    [scopedQuestions, mode, typeFilter]
  );

  const typeCounts = useMemo(() => {
    const base = scopedQuestions.filter((q) => (mode === 'wrong' ? q.inWrongPool : true));
    return {
      all: base.length,
      single: base.filter((q) => q.type === 'single').length,
      multiple: base.filter((q) => q.type === 'multiple').length,
      judge: base.filter((q) => q.type === 'judge').length,
      short: base.filter((q) => q.type === 'short').length,
    };
  }, [scopedQuestions, mode]);

  const latestInProgressPractice = useMemo(
    () =>
      sessions.find(
        (s) => s.status === 'in_progress' && (s.kind === 'practice' || s.kind === 'wrong')
      ),
    [sessions]
  );

  const latestInProgressMock = useMemo(
    () => sessions.find((s) => s.status === 'in_progress' && s.kind === 'mock'),
    [sessions]
  );

  const mockQuestionCount = Math.min(100, questions.length);

  // Empty state when no questions exist
  if (questions.length === 0) {
    return (
      <div className="bg-white px-6 py-14 text-center sm:rounded-lg sm:border sm:border-[#EBECEF] sm:px-12 sm:py-16">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-[#EBF3FF] text-[#3A8BFF]">
          <Upload className="h-6 w-6" />
        </div>
        <h2 className="text-[19px] font-semibold text-[#1F2329]">开始你的期末复习</h2>
        <p className="mx-auto mt-2.5 max-w-md text-[14px] leading-relaxed text-[#646A73]">
          导入 Excel、CSV、JSON 或文本题库后，即可进行随机刷题、专项错题训练与 20 分钟模拟考试，所有进度均保存在本地。
        </p>
        <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <button
            onClick={onGoImport}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#3A8BFF] px-6 py-3 text-[14px] font-medium text-white transition hover:bg-[#2573EB] sm:w-auto"
          >
            <Upload className="h-4 w-4" />
            导入题库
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

  return (
    <div className="space-y-3 pb-24 sm:space-y-4 sm:pb-10">
      {/* Top Calm Overview Metrics */}
      <div className="grid grid-cols-3 divide-x divide-[#F0F1F5] border-b border-[#EBECEF] bg-white py-4 sm:rounded-lg sm:border">
        <div className="px-3 text-center">
          <div className="text-[20px] font-semibold text-[#1F2329] sm:text-[22px]">
            {questions.length}
          </div>
          <div className="mt-0.5 text-[12px] text-[#8C95A4]">题库总题数</div>
        </div>
        <div className="px-3 text-center">
          <div
            className={`text-[20px] font-semibold sm:text-[22px] ${
              totalWrongAll > 0 ? 'text-[#F54A45]' : 'text-[#1F2329]'
            }`}
          >
            {totalWrongAll}
          </div>
          <div className="mt-0.5 text-[12px] text-[#8C95A4]">待攻克错题</div>
        </div>
        <div className="px-3 text-center">
          <div className="text-[20px] font-semibold text-[#3A8BFF] sm:text-[22px]">
            {totalAttempts}
          </div>
          <div className="mt-0.5 text-[12px] text-[#8C95A4]">累计作答</div>
        </div>
      </div>

      {/* Resume Unfinished Practice Card (if exists) */}
      {latestInProgressPractice && (
        <div className="border-y border-[#EBECEF] bg-white px-5 py-4 sm:rounded-lg sm:border sm:px-7 sm:py-5">
          <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center rounded bg-[#EBF3FF] px-2 py-0.5 text-[11px] font-medium text-[#3A8BFF]">
                  进行中
                </span>
                <span className="truncate text-[15px] font-semibold text-[#1F2329]">
                  {latestInProgressPractice.title}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-[#8C95A4]">
                <span>
                  进度 {latestInProgressPractice.answeredCount} /{' '}
                  {latestInProgressPractice.deckIds.length} 题
                </span>
                <span>停在第 {latestInProgressPractice.currentIndex + 1} 题</span>
                <span>{formatRelativeTime(latestInProgressPractice.updatedAt)}</span>
              </div>
              {/* Clean progress bar */}
              <div className="mt-2.5 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-[#EEF0F4]">
                <div
                  className="h-full rounded-full bg-[#3A8BFF] transition-all"
                  style={{
                    width: `${
                      latestInProgressPractice.deckIds.length > 0
                        ? Math.round(
                            (latestInProgressPractice.answeredCount /
                              latestInProgressPractice.deckIds.length) *
                              100
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => onResumeSession(latestInProgressPractice.id)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#3A8BFF] px-5 py-2.5 text-[14px] font-medium text-white transition hover:bg-[#2573EB] sm:flex-none"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                继续刷题
              </button>
              <button
                type="button"
                onClick={() =>
                  onStartPractice({
                    mode: latestInProgressPractice.kind === 'wrong' ? 'wrong' : 'practice',
                    bankId: latestInProgressPractice.bankId,
                    typeFilter: latestInProgressPractice.typeFilter,
                  })
                }
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#DCDFE6] bg-white px-3.5 py-2.5 text-[13.5px] text-[#646A73] transition hover:bg-[#F7F8FA] hover:text-[#1F2329]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重头开始
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Two-Column / Stacked Entry Cards: 随机刷题 + 模拟考试 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:gap-4">
        {/* Practice Setup Card */}
        <div className="border-y border-[#EBECEF] bg-white px-5 py-5 sm:col-span-7 sm:rounded-lg sm:border sm:px-7 sm:py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="h-[17px] w-[4px] rounded-[1px] bg-[#3A8BFF]" />
              <h2 className="text-[16.5px] font-semibold text-[#1F2329]">随机刷题</h2>
            </div>
            <label className="flex cursor-pointer items-center gap-1.5 text-[12.5px] text-[#646A73] select-none">
              <input
                type="checkbox"
                checked={settings.instantSubmitSingle}
                onChange={(e) =>
                  onUpdateSettings({ instantSubmitSingle: e.target.checked })
                }
                className="h-3.5 w-3.5 accent-[#3A8BFF]"
              />
              <span>单选即判</span>
            </label>
          </div>

          <div className="mt-4 space-y-4">
            {/* Mode Switch */}
            <div>
              <div className="mb-1.5 text-[12.5px] text-[#8C95A4]">练习范围</div>
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#F4F5F7] p-1">
                <button
                  type="button"
                  onClick={() => setMode('practice')}
                  className={`rounded-md py-2 text-[13.5px] font-medium transition ${
                    mode === 'practice'
                      ? 'bg-white text-[#1F2329] shadow-2xs'
                      : 'text-[#646A73] hover:text-[#1F2329]'
                  }`}
                >
                  全部随机 ({scopedQuestions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMode('wrong')}
                  className={`rounded-md py-2 text-[13.5px] font-medium transition ${
                    mode === 'wrong'
                      ? 'bg-white text-[#F54A45] shadow-2xs'
                      : 'text-[#646A73] hover:text-[#1F2329]'
                  }`}
                >
                  只刷错题 ({wrongPoolCount})
                </button>
              </div>
            </div>

            {/* Bank Select */}
            <div>
              <div className="mb-1.5 text-[12.5px] text-[#8C95A4]">选择题库</div>
              <select
                value={validBankId}
                onChange={(e) => setBankId(e.target.value)}
                aria-label="选择题库"
                className="w-full rounded-lg border border-[#E5E6EB] bg-[#FAFAFC] px-3 py-2.5 text-[14px] text-[#1F2329] outline-none transition focus:border-[#3A8BFF] focus:bg-white"
              >
                <option value="all">全部题库（共 {questions.length} 题）</option>
                {banks.map((b) => {
                  const cnt = questions.filter((q) => q.bankId === b.id).length;
                  return (
                    <option key={b.id} value={b.id}>
                      {b.name}（{cnt} 题）
                    </option>
                  );
                })}
              </select>
            </div>

            {/* Type Filter Pills */}
            <div>
              <div className="mb-1.5 text-[12.5px] text-[#8C95A4]">题型筛选</div>
              <div className="flex flex-wrap gap-2">
                {(['all', 'single', 'multiple', 'judge', 'short'] as const).map((t) => {
                  const active = typeFilter === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTypeFilter(t)}
                      className={`rounded-md border px-2.5 py-1.5 text-[12.5px] transition ${
                        active
                          ? 'border-[#3A8BFF] bg-[#EBF3FF] font-medium text-[#3A8BFF]'
                          : 'border-[#E5E6EB] bg-white text-[#646A73] hover:border-[#C9CDD4]'
                      }`}
                    >
                      {t === 'all' ? '全部' : QUESTION_TYPE_LABELS[t]}
                      <span className="ml-1 opacity-75">{typeCounts[t]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              disabled={matchingCount === 0}
              onClick={() =>
                onStartPractice({ mode, bankId: validBankId, typeFilter })
              }
              className="mt-1 flex w-full items-center justify-center gap-2 rounded-lg bg-[#3A8BFF] py-3 text-[15px] font-medium text-white transition hover:bg-[#2573EB] active:scale-[0.995] disabled:cursor-not-allowed disabled:bg-[#D5E4FF]"
            >
              <Play className="h-4 w-4 fill-current" />
              {matchingCount > 0 ? `开始刷题（${matchingCount} 题）` : '当前条件下暂无题目'}
            </button>
          </div>
        </div>

        {/* Mock Exam Card (Zero-config: 20 min, 100 random Qs, 1 pt each) */}
        <div className="flex flex-col justify-between border-y border-[#EBECEF] bg-white px-5 py-5 sm:col-span-5 sm:rounded-lg sm:border sm:px-6 sm:py-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-[17px] w-[4px] rounded-[1px] bg-[#3A8BFF]" />
              <h2 className="text-[16.5px] font-semibold text-[#1F2329]">模拟考试</h2>
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-[#646A73]">
              还原真实考场节奏，交卷后自动评分并收录错题，无需额外设置。
            </p>

            {/* Key Exam Rules */}
            <div className="mt-4 divide-y divide-[#F4F5F7] rounded-lg border border-[#F0F1F5] bg-[#FAFAFC] px-4 py-1 text-[13px]">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#8C95A4]">考试时间</span>
                <span className="font-medium text-[#1F2329]">20 分钟倒计时</span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#8C95A4]">随机题量</span>
                <span className="font-medium text-[#1F2329]">
                  {mockQuestionCount} 题
                  {questions.length < 100 ? '（题库不足100全抽）' : ''}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#8C95A4]">计分规则</span>
                <span className="font-medium text-[#1F2329]">
                  每题 1 分 · 满分 {mockQuestionCount} 分
                </span>
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-2">
            {latestInProgressMock ? (
              <>
                <button
                  type="button"
                  onClick={() => onResumeSession(latestInProgressMock.id)}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1F2329] py-3 text-[14.5px] font-medium text-white transition hover:bg-[#333942]"
                >
                  <Clock className="h-4 w-4" />
                  继续模考（剩余{' '}
                  {formatCountdown(
                    (latestInProgressMock.timeLimitSec ?? 1200) -
                      latestInProgressMock.elapsedSec
                  )}
                  ）
                </button>
                <button
                  type="button"
                  onClick={onStartMockExam}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#DCDFE6] bg-white py-2.5 text-[13.5px] font-medium text-[#646A73] transition hover:bg-[#F7F8FA] hover:text-[#1F2329]"
                >
                  重新开考
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onStartMockExam}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#3A8BFF] bg-[#F5F9FF] py-3 text-[15px] font-medium text-[#3A8BFF] transition hover:bg-[#EBF3FF] active:scale-[0.995]"
              >
                <FileCheck2 className="h-4 w-4" />
                开始模拟考
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Practice & Mock Exam History */}
      <div className="border-y border-[#EBECEF] bg-white sm:rounded-lg sm:border">
        <div className="flex items-center justify-between border-b border-[#F0F1F5] px-5 py-3.5 sm:px-7">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#3A8BFF]" />
            <h3 className="text-[15px] font-semibold text-[#1F2329]">刷题记录</h3>
            <span className="text-[12.5px] text-[#999999]">({sessions.length})</span>
          </div>
        </div>

        {sessions.length === 0 ? (
          <div className="px-5 py-10 text-center text-[13.5px] text-[#8C95A4]">
            暂无刷题记录，点击上方「开始刷题」或「开始模拟考」后会自动记录每次进度。
          </div>
        ) : (
          <div className="divide-y divide-[#F0F1F5]">
            {sessions.slice(0, 12).map((s) => {
              const total = s.deckIds.length;
              const isMock = s.kind === 'mock';
              const isInProgress = s.status === 'in_progress';
              const acc =
                s.answeredCount > 0 ? Math.round((s.correctCount / s.answeredCount) * 100) : 0;

              return (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-[#FAFAFC] sm:px-7"
                >
                  <button
                    type="button"
                    onClick={() => onResumeSession(s.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                          isMock
                            ? 'bg-[#EEF2FF] text-[#4F46E5]'
                            : s.kind === 'wrong'
                              ? 'bg-[#FFF1F0] text-[#F54A45]'
                              : 'bg-[#EBF3FF] text-[#3A8BFF]'
                        }`}
                      >
                        {isMock ? '模拟考' : s.kind === 'wrong' ? '错题' : '刷题'}
                      </span>
                      <span className="truncate text-[14px] font-medium text-[#1F2329]">
                        {s.title}
                      </span>
                      {isInProgress ? (
                        <span className="text-[11.5px] font-medium text-[#3A8BFF]">进行中</span>
                      ) : (
                        <span className="text-[11.5px] text-[#16A34A]">已完成</span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-[#8C95A4]">
                      {isMock && !isInProgress ? (
                        <span className="font-medium text-[#1F2329]">
                          得分 {s.correctCount} / {total} 分
                        </span>
                      ) : (
                        <span>
                          已答 {s.answeredCount}/{total} 题
                          {!isMock && s.answeredCount > 0 ? ` · 正确率 ${acc}%` : ''}
                        </span>
                      )}
                      <span>用时 {formatDurationShort(s.elapsedSec)}</span>
                      <span>{formatRelativeTime(s.updatedAt)}</span>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onResumeSession(s.id)}
                      className="inline-flex items-center gap-0.5 rounded-md border border-[#E5E6EB] bg-white px-2.5 py-1.5 text-[12.5px] font-medium text-[#3A8BFF] transition hover:border-[#3A8BFF] hover:bg-[#F5F9FF]"
                    >
                      {isInProgress ? '继续' : '查看'}
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSession(s.id)}
                      title="删除此条记录"
                      className="rounded-md p-1.5 text-[#A0A6B1] transition hover:bg-[#FFF1F0] hover:text-[#F54A45]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
