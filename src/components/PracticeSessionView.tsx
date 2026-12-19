import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import {
  QUESTION_TYPE_LABELS,
  type AppSettings,
  type Question,
  type QuestionBank,
  type SessionAnswer,
  type StudySession,
} from '../types';
import { isObjectiveCorrect, normalizeChoiceAnswer } from '../utils/questionUtils';

interface PracticeSessionViewProps {
  session: StudySession;
  banks: QuestionBank[];
  questions: Question[];
  settings: AppSettings;
  onUpdateSession: (updated: StudySession) => void;
  onRecordAnswer: (questionId: string, isCorrect: boolean) => void;
  onRecordBatchAnswers: (results: { questionId: string; isCorrect: boolean }[]) => void;
  onMarkMastered: (questionId: string) => void;
  onBackToHub: () => void;
  onRestartSame: (session: StudySession) => void;
}

const EMPTY_ANSWER: SessionAnswer = {
  selectedKeys: [],
  shortInput: '',
  submitted: false,
  selfGraded: null,
  isCorrect: null,
};

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  }
  return [m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

function summarizeSessionAnswers(
  deckIds: string[],
  answers: Record<string, SessionAnswer>,
  isMock: boolean
): { answeredCount: number; correctCount: number; wrongCount: number } {
  let answeredCount = 0;
  let correctCount = 0;
  let wrongCount = 0;
  for (const id of deckIds) {
    const ans = answers[id];
    if (!ans) continue;
    const hasInput = ans.selectedKeys.length > 0 || ans.shortInput.trim().length > 0;
    if (isMock ? hasInput : ans.submitted) {
      answeredCount++;
    }
    if (ans.isCorrect === true) correctCount++;
    else if (ans.isCorrect === false) wrongCount++;
  }
  return { answeredCount, correctCount, wrongCount };
}

export const PracticeSessionView: React.FC<PracticeSessionViewProps> = ({
  session,
  banks,
  questions,
  settings,
  onUpdateSession,
  onRecordAnswer,
  onRecordBatchAnswers,
  onMarkMastered,
  onBackToHub,
  onRestartSame,
}) => {
  const [showAnswerSheet, setShowAnswerSheet] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<'wrong' | 'all'>('wrong');
  const [elapsedSec, setElapsedSec] = useState<number>(session.elapsedSec);

  const isMock = session.kind === 'mock';
  const isCompleted = session.status === 'completed';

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

  // Filter deckIds to still-existing questions
  const validDeckIds = useMemo(
    () => session.deckIds.filter((id) => questionMap.has(id)),
    [session.deckIds, questionMap]
  );

  const safeIndex = Math.min(Math.max(0, session.currentIndex), Math.max(0, validDeckIds.length - 1));
  const currentQuestionId = validDeckIds[safeIndex];
  const currentQuestion = currentQuestionId ? questionMap.get(currentQuestionId) : undefined;
  const currentAnswer: SessionAnswer = currentQuestion
    ? session.answers[currentQuestion.id] ?? EMPTY_ANSWER
    : EMPTY_ANSWER;

  // Keep local timer synced when switching sessions
  const sessionIdRef = useRef(session.id);
  useEffect(() => {
    if (sessionIdRef.current !== session.id) {
      sessionIdRef.current = session.id;
      setElapsedSec(session.elapsedSec);
    }
  }, [session.id, session.elapsedSec]);

  // Helper to commit session changes with latest elapsed time
  const commitSessionUpdate = useCallback(
    (patch: Partial<StudySession>, nextAnswers?: Record<string, SessionAnswer>) => {
      const mergedAnswers = nextAnswers ?? session.answers;
      const counts = summarizeSessionAnswers(validDeckIds, mergedAnswers, isMock);
      onUpdateSession({
        ...session,
        ...patch,
        answers: mergedAnswers,
        elapsedSec,
        updatedAt: Date.now(),
        answeredCount: counts.answeredCount,
        correctCount: counts.correctCount,
        wrongCount: counts.wrongCount,
      });
    },
    [session, validDeckIds, isMock, elapsedSec, onUpdateSession]
  );

  // Finalize Mock Exam or Finish Practice Round
  const finalizeMockExam = useCallback(
    (finalElapsed?: number) => {
      const gradedAnswers: Record<string, SessionAnswer> = { ...session.answers };
      const batchResults: { questionId: string; isCorrect: boolean }[] = [];

      for (const qid of validDeckIds) {
        const q = questionMap.get(qid);
        if (!q) continue;
        const prev = gradedAnswers[qid] ?? EMPTY_ANSWER;

        if (q.type === 'short') {
          const hasText = prev.shortInput.trim().length > 0;
          gradedAnswers[qid] = {
            ...prev,
            submitted: true,
            isCorrect: prev.selfGraded ?? (hasText ? null : false),
          };
          if (!hasText && prev.selfGraded === null) {
            batchResults.push({ questionId: qid, isCorrect: false });
          }
        } else {
          const correct =
            prev.selectedKeys.length > 0 ? isObjectiveCorrect(q, prev.selectedKeys) : false;
          gradedAnswers[qid] = {
            ...prev,
            submitted: true,
            isCorrect: correct,
          };
          batchResults.push({ questionId: qid, isCorrect: correct });
        }
      }

      if (batchResults.length > 0) {
        onRecordBatchAnswers(batchResults);
      }

      const counts = summarizeSessionAnswers(validDeckIds, gradedAnswers, true);
      const usedSec = finalElapsed ?? elapsedSec;
      onUpdateSession({
        ...session,
        answers: gradedAnswers,
        status: 'completed',
        completedAt: Date.now(),
        updatedAt: Date.now(),
        elapsedSec: usedSec,
        answeredCount: counts.answeredCount,
        correctCount: counts.correctCount,
        wrongCount: counts.wrongCount,
      });
      setShowSubmitConfirm(false);
      setShowAnswerSheet(false);
      setReviewFilter(counts.wrongCount > 0 ? 'wrong' : 'all');
    },
    [session, validDeckIds, questionMap, elapsedSec, onRecordBatchAnswers, onUpdateSession]
  );

  const finalizePracticeRound = useCallback(() => {
    commitSessionUpdate({
      status: 'completed',
      completedAt: Date.now(),
    });
    setShowAnswerSheet(false);
    setReviewFilter(session.wrongCount > 0 ? 'wrong' : 'all');
  }, [commitSessionUpdate, session.wrongCount]);

  // Live timer tick (1s) + periodic save every 10s + auto-submit on mock exam timeout
  const finalizeMockRef = useRef(finalizeMockExam);
  finalizeMockRef.current = finalizeMockExam;

  useEffect(() => {
    if (isCompleted || validDeckIds.length === 0) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        if (isMock && session.timeLimitSec && next >= session.timeLimitSec) {
          window.setTimeout(() => finalizeMockRef.current(session.timeLimitSec), 0);
          return session.timeLimitSec;
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isCompleted, validDeckIds.length, isMock, session.timeLimitSec]);

  // Sync elapsedSec back when returning to hub
  const handleBack = useCallback(() => {
    if (!isCompleted) {
      commitSessionUpdate({ currentIndex: safeIndex });
    }
    onBackToHub();
  }, [isCompleted, commitSessionUpdate, safeIndex, onBackToHub]);

  // Answer interactions
  const handleSubmitPracticeQuestion = useCallback(
    (overrideKeys?: string[]) => {
      if (!currentQuestion || isMock || currentAnswer.submitted) return;
      const finalKeys = overrideKeys ?? currentAnswer.selectedKeys;

      if (currentQuestion.type === 'short') {
        const nextAnswers = {
          ...session.answers,
          [currentQuestion.id]: {
            ...currentAnswer,
            submitted: true,
          },
        };
        commitSessionUpdate({}, nextAnswers);
        return;
      }

      if (finalKeys.length === 0) return;
      const correct = isObjectiveCorrect(currentQuestion, finalKeys);
      const nextAnswers = {
        ...session.answers,
        [currentQuestion.id]: {
          ...currentAnswer,
          selectedKeys: finalKeys,
          submitted: true,
          isCorrect: correct,
        },
      };
      commitSessionUpdate({}, nextAnswers);
      onRecordAnswer(currentQuestion.id, correct);
    },
    [currentQuestion, isMock, currentAnswer, session.answers, commitSessionUpdate, onRecordAnswer]
  );

  const handleSelectOption = useCallback(
    (keyOrValue: string) => {
      if (!currentQuestion) return;
      if (!isMock && currentAnswer.submitted) return;

      let nextKeys: string[];
      if (currentQuestion.type === 'single' || currentQuestion.type === 'judge') {
        nextKeys = [keyOrValue];
      } else {
        nextKeys = currentAnswer.selectedKeys.includes(keyOrValue)
          ? currentAnswer.selectedKeys.filter((k) => k !== keyOrValue)
          : [...currentAnswer.selectedKeys, keyOrValue].sort();
      }

      if (!isMock && settings.instantSubmitSingle && (currentQuestion.type === 'single' || currentQuestion.type === 'judge')) {
        handleSubmitPracticeQuestion(nextKeys);
        return;
      }

      const nextAnswers = {
        ...session.answers,
        [currentQuestion.id]: {
          ...currentAnswer,
          selectedKeys: nextKeys,
        },
      };
      commitSessionUpdate({}, nextAnswers);
    },
    [
      currentQuestion,
      isMock,
      currentAnswer,
      settings.instantSubmitSingle,
      handleSubmitPracticeQuestion,
      session.answers,
      commitSessionUpdate,
    ]
  );

  const handleShortInputChange = useCallback(
    (val: string) => {
      if (!currentQuestion) return;
      if (!isMock && currentAnswer.submitted) return;
      const nextAnswers = {
        ...session.answers,
        [currentQuestion.id]: {
          ...currentAnswer,
          shortInput: val,
        },
      };
      commitSessionUpdate({}, nextAnswers);
    },
    [currentQuestion, isMock, currentAnswer, session.answers, commitSessionUpdate]
  );

  const handleSelfGrade = useCallback(
    (qid: string, isCorrect: boolean) => {
      const prev = session.answers[qid] ?? EMPTY_ANSWER;
      if (prev.selfGraded !== null) return;
      const nextAnswers = {
        ...session.answers,
        [qid]: {
          ...prev,
          submitted: true,
          selfGraded: isCorrect,
          isCorrect,
        },
      };
      commitSessionUpdate({}, nextAnswers);
      onRecordAnswer(qid, isCorrect);
    },
    [session.answers, commitSessionUpdate, onRecordAnswer]
  );

  const handleNavigate = useCallback(
    (targetIdx: number) => {
      const clamped = Math.min(Math.max(0, targetIdx), Math.max(0, validDeckIds.length - 1));
      commitSessionUpdate({ currentIndex: clamped });
      setShowAnswerSheet(false);
    },
    [validDeckIds.length, commitSessionUpdate]
  );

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
      if (isCompleted || !currentQuestion || showAnswerSheet || showSubmitConfirm) return;

      if (e.key === 'ArrowLeft' && safeIndex > 0) {
        e.preventDefault();
        handleNavigate(safeIndex - 1);
        return;
      }
      if (e.key === 'ArrowRight' && safeIndex < validDeckIds.length - 1) {
        e.preventDefault();
        handleNavigate(safeIndex + 1);
        return;
      }

      const key = e.key.toUpperCase();
      if (isMock || !currentAnswer.submitted) {
        if (currentQuestion.type === 'judge') {
          if (key === '1' || key === 'T' || key === 'A') handleSelectOption('正确');
          if (key === '2' || key === 'F' || key === 'B') handleSelectOption('错误');
        } else if (currentQuestion.type === 'single' || currentQuestion.type === 'multiple') {
          const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
          const digitIdx = ['1', '2', '3', '4', '5', '6'].indexOf(key);
          const targetKey =
            digitIdx >= 0 ? letters[digitIdx] : letters.includes(key) ? key : null;
          if (targetKey && currentQuestion.options.some((o) => o.key === targetKey)) {
            handleSelectOption(targetKey);
          }
        }
        if (!isMock && e.key === 'Enter') {
          if (currentQuestion.type === 'short' || currentAnswer.selectedKeys.length > 0) {
            e.preventDefault();
            handleSubmitPracticeQuestion();
          }
        }
      } else if (!isMock && e.key === 'Enter') {
        if (currentQuestion.type !== 'short' || currentAnswer.selfGraded !== null) {
          e.preventDefault();
          if (safeIndex < validDeckIds.length - 1) {
            handleNavigate(safeIndex + 1);
          } else {
            finalizePracticeRound();
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isCompleted,
    currentQuestion,
    showAnswerSheet,
    showSubmitConfirm,
    safeIndex,
    validDeckIds.length,
    isMock,
    currentAnswer,
    handleNavigate,
    handleSelectOption,
    handleSubmitPracticeQuestion,
    finalizePracticeRound,
  ]);

  const remainingSec = isMock ? Math.max(0, (session.timeLimitSec ?? 1200) - elapsedSec) : 0;
  const isUrgentTime = isMock && remainingSec <= 180;
  const unansweredCount = Math.max(0, validDeckIds.length - session.answeredCount);

  // =========================================================================
  // COMPLETED REPORT & REVIEW SCREEN (Mock Exam & Practice Summary)
  // =========================================================================
  if (isCompleted) {
    const total = validDeckIds.length;
    const accuracy = total > 0 ? Math.round((session.correctCount / total) * 100) : 0;
    const reviewItems = validDeckIds
      .map((id, idx) => ({
        index: idx + 1,
        question: questionMap.get(id)!,
        ans: session.answers[id] ?? EMPTY_ANSWER,
      }))
      .filter((item) => {
        if (reviewFilter === 'all') return true;
        return item.ans.isCorrect !== true;
      });

    return (
      <div className="space-y-3 pb-24 sm:space-y-4 sm:pb-10">
        {/* Top Back Strip */}
        <div className="flex items-center justify-between border-b border-[#EBECEF] bg-white px-4 py-3 sm:rounded-lg sm:border sm:px-7">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1 text-[14px] text-[#646A73] transition hover:text-[#1F2329]"
          >
            <ChevronLeft className="h-4 w-4" />
            返回刷题大厅
          </button>
          <span className="text-[14px] font-medium text-[#1F2329]">
            {isMock ? '模拟考试成绩单' : '本轮刷题复盘'}
          </span>
          <button
            type="button"
            onClick={() => onRestartSame(session)}
            className="inline-flex items-center gap-1 text-[13.5px] font-medium text-[#3A8BFF] hover:opacity-80"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {isMock ? '重考' : '再刷一轮'}
          </button>
        </div>

        {/* Score / Summary Sheet */}
        <div className="border-y border-[#EBECEF] bg-white px-5 py-6 text-center sm:rounded-lg sm:border sm:px-8 sm:py-8">
          <div className="text-[13px] text-[#8C95A4]">
            {isMock ? '模拟考试总分（每题 1 分）' : session.title}
          </div>
          <div className="mt-2 flex items-baseline justify-center gap-1">
            <span className="text-[44px] font-bold tracking-tight text-[#3A8BFF]">
              {isMock ? session.correctCount : `${accuracy}%`}
            </span>
            <span className="text-[15px] text-[#8C95A4]">
              {isMock ? `/ ${total} 分` : '正确率'}
            </span>
          </div>

          <div className="mx-auto mt-5 grid max-w-md grid-cols-3 divide-x divide-[#F0F1F5] rounded-lg border border-[#F0F1F5] bg-[#FAFAFC] py-3">
            <div>
              <div className="text-[17px] font-semibold text-[#16A34A]">
                {session.correctCount}
              </div>
              <div className="mt-0.5 text-[12px] text-[#8C95A4]">答对</div>
            </div>
            <div>
              <div className="text-[17px] font-semibold text-[#F54A45]">
                {total - session.correctCount}
              </div>
              <div className="mt-0.5 text-[12px] text-[#8C95A4]">错题/未答</div>
            </div>
            <div>
              <div className="font-mono text-[17px] font-semibold text-[#1F2329]">
                {formatClock(session.elapsedSec)}
              </div>
              <div className="mt-0.5 text-[12px] text-[#8C95A4]">用时</div>
            </div>
          </div>

          {total - session.correctCount > 0 && (
            <p className="mt-3.5 text-[12.5px] text-[#8C95A4]">
              本次做错的客观题已自动加入错题池，可随时在错题本中专项复习。
            </p>
          )}
        </div>

        {/* Review Filter Strip */}
        <div className="border-y border-[#EBECEF] bg-white sm:rounded-lg sm:border">
          <div className="flex items-center justify-between border-b border-[#F0F1F5] px-5 py-3 sm:px-7">
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => setReviewFilter('wrong')}
                className={`relative pb-1 text-[14px] font-medium transition ${
                  reviewFilter === 'wrong'
                    ? 'text-[#3A8BFF]'
                    : 'text-[#646A73] hover:text-[#1F2329]'
                }`}
              >
                只看错题/未答 ({total - session.correctCount})
                {reviewFilter === 'wrong' && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#3A8BFF]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setReviewFilter('all')}
                className={`relative pb-1 text-[14px] font-medium transition ${
                  reviewFilter === 'all'
                    ? 'text-[#3A8BFF]'
                    : 'text-[#646A73] hover:text-[#1F2329]'
                }`}
              >
                全部题目 ({total})
                {reviewFilter === 'all' && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#3A8BFF]" />
                )}
              </button>
            </div>
          </div>

          {reviewItems.length === 0 ? (
            <div className="px-5 py-12 text-center text-[14px] text-[#16A34A]">
              全部答对，没有错题！
            </div>
          ) : (
            <div className="divide-y divide-[#EBECEF]">
              {reviewItems.map(({ index, question: q, ans }) => {
                const isRight = ans.isCorrect === true;
                const needsShortGrade = q.type === 'short' && ans.selfGraded === null;

                return (
                  <div key={q.id} className="px-5 py-5 sm:px-8 sm:py-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="h-[16px] w-[4px] rounded-[1px] bg-[#3A8BFF]" />
                        <span className="text-[16px] font-semibold text-[#1F2329]">
                          {index}.{QUESTION_TYPE_LABELS[q.type]}
                        </span>
                        {isMock && <span className="text-[12.5px] text-[#999999]">(1分)</span>}
                        {needsShortGrade ? (
                          <span className="rounded bg-[#FFFBEB] px-2 py-0.5 text-[11.5px] font-medium text-[#D97706]">
                            待自评
                          </span>
                        ) : isRight ? (
                          <span className="rounded bg-[#ECFDF5] px-2 py-0.5 text-[11.5px] font-medium text-[#16A34A]">
                            +1 分
                          </span>
                        ) : (
                          <span className="rounded bg-[#FFF1F0] px-2 py-0.5 text-[11.5px] font-medium text-[#F54A45]">
                            {ans.selectedKeys.length === 0 && !ans.shortInput.trim()
                              ? '未作答'
                              : '答错'}
                          </span>
                        )}
                      </div>

                      {q.inWrongPool && (
                        <button
                          type="button"
                          onClick={() => onMarkMastered(q.id)}
                          className="rounded-md border border-[#86EFAC] bg-[#F0FDF4] px-2.5 py-1 text-[12px] font-medium text-[#15803D] hover:bg-[#DCFCE7]"
                        >
                          标记已掌握
                        </button>
                      )}
                    </div>

                    <p className="mt-3 whitespace-pre-wrap text-[15px] leading-[1.7] text-[#222222]">
                      {q.stem}
                    </p>

                    {q.options.length > 0 && q.type !== 'judge' && (
                      <div className="mt-3.5 space-y-2">
                        {q.options.map((opt) => {
                          const picked = ans.selectedKeys.includes(opt.key);
                          const isStd = normalizeChoiceAnswer(q.answer).includes(opt.key);
                          let cCls = 'border-[#D9DCE3] text-[#8C95A4]';
                          let tCls = 'text-[#4E5969]';
                          if (isStd) {
                            cCls = 'border-[#16A34A] bg-[#16A34A] text-white';
                            tCls = 'text-[#15803D] font-medium';
                          } else if (picked && !isStd) {
                            cCls = 'border-[#F54A45] bg-[#F54A45] text-white';
                            tCls = 'text-[#DC2626]';
                          }
                          return (
                            <div key={opt.key} className="flex items-start gap-3">
                              <span
                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[12.5px] ${cCls}`}
                              >
                                {opt.key}
                              </span>
                              <span className={`pt-0.5 text-[14px] ${tCls}`}>{opt.text}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {needsShortGrade && (
                      <div className="mt-3.5 flex flex-wrap items-center gap-2.5 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-[13px]">
                        <span className="text-[#92400E]">请对照参考答案自评：</span>
                        <button
                          type="button"
                          onClick={() => handleSelfGrade(q.id, true)}
                          className="rounded-md bg-[#16A34A] px-3 py-1 text-[12.5px] font-medium text-white hover:bg-[#15803D]"
                        >
                          判对 (+1分)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelfGrade(q.id, false)}
                          className="rounded-md bg-[#F54A45] px-3 py-1 text-[12.5px] font-medium text-white hover:bg-[#DC2626]"
                        >
                          判错 (加错题)
                        </button>
                      </div>
                    )}

                    <div className="mt-4 rounded-lg bg-[#F8F9FB] px-4 py-3 text-[13.5px]">
                      <div className="flex flex-wrap gap-x-6 gap-y-1">
                        <div>
                          <span className="text-[#8C95A4]">你的作答：</span>
                          <span className={isRight ? 'font-medium text-[#16A34A]' : 'font-medium text-[#F54A45]'}>
                            {q.type === 'short'
                              ? ans.shortInput.trim() || '未填写'
                              : ans.selectedKeys.join('') || '未作答'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[#8C95A4]">正确答案：</span>
                          <span className="font-semibold text-[#16A34A]">{q.answer}</span>
                        </div>
                      </div>
                      {q.explanation && (
                        <div className="mt-2 border-t border-[#EBECEF] pt-2 text-[#4E5969]">
                          <span className="font-medium text-[#646A73]">解析：</span>
                          <span className="whitespace-pre-wrap leading-relaxed">
                            {q.explanation}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // ACTIVE FOCUSED PRACTICE / MOCK EXAM SCREEN (ZERO FILTER CLUTTER!)
  // =========================================================================
  if (!currentQuestion) {
    return (
      <div className="bg-white px-6 py-14 text-center sm:rounded-lg sm:border sm:border-[#EBECEF]">
        <p className="text-[15px] text-[#646A73]">该记录中的题目已被删除或为空。</p>
        <button
          type="button"
          onClick={onBackToHub}
          className="mt-4 rounded-lg bg-[#3A8BFF] px-5 py-2.5 text-[14px] font-medium text-white"
        >
          返回刷题大厅
        </button>
      </div>
    );
  }

  const showResultFeedback = !isMock && currentAnswer.submitted;
  const isLastQuestion = safeIndex === validDeckIds.length - 1;

  return (
    <div className="pb-24 sm:pb-10">
      {/* Ultra-Clean Top Exam Strip: ONLY < 返回 | 计时/倒计时 | 答题卡 (+ 交卷 in mock) */}
      <div className="sticky top-13 z-20 flex items-center justify-between border-b border-[#EBECEF] bg-white px-4 py-2.5 sm:static sm:rounded-t-lg sm:border sm:px-8 sm:py-3.5">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center gap-0.5 text-[14px] text-[#646A73] transition hover:text-[#1F2329]"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>返回</span>
        </button>

        {/* Center Timer */}
        <div
          className={`flex items-center gap-1.5 text-[14px] ${
            isUrgentTime ? 'font-semibold text-[#F54A45]' : 'text-[#333333]'
          }`}
        >
          <Clock className="h-3.5 w-3.5 opacity-75" />
          <span className="text-[#8C95A4]">{isMock ? '剩余' : '计时'}</span>
          <span className="font-mono font-medium tracking-wide">
            {isMock ? formatClock(remainingSec) : formatClock(elapsedSec)}
          </span>
        </div>

        {/* Right: Answer Sheet + Submit Exam */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowAnswerSheet(true)}
            className="flex flex-col items-end leading-tight text-[#3A8BFF] transition hover:opacity-80"
          >
            <span className="text-[13.5px] font-medium">答题卡</span>
            <span className="text-[11px] text-[#5B9BFF]">
              ({session.answeredCount}/{validDeckIds.length})
            </span>
          </button>

          {isMock && (
            <button
              type="button"
              onClick={() => setShowSubmitConfirm(true)}
              className="rounded-md bg-[#3A8BFF] px-3 py-1.5 text-[13px] font-medium text-white transition hover:bg-[#2573EB]"
            >
              交卷
            </button>
          )}
        </div>
      </div>

      {/* Subtle gap on mobile */}
      <div className="h-2 bg-[#F4F5F7] sm:hidden" />

      {/* Clean White Question Sheet */}
      <div className="bg-white px-5 py-6 sm:rounded-b-lg sm:border sm:border-t-0 sm:border-[#EBECEF] sm:px-9 sm:py-8">
        {/* Signature Heading: | 1.单选题 (1分 / 题库名) */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="h-[18px] w-[4px] shrink-0 rounded-[1px] bg-[#3A8BFF]" />
          <h2 className="text-[17px] font-semibold tracking-tight text-[#1F2329] sm:text-[18px]">
            {safeIndex + 1}.{QUESTION_TYPE_LABELS[currentQuestion.type]}
          </h2>
          <span className="text-[13px] text-[#999999]">
            {isMock
              ? '(1分)'
              : currentQuestion.inWrongPool
                ? `(错题池 · 错${currentQuestion.wrongCount}次)`
                : `(${bankNameMap.get(currentQuestion.bankId) ?? '题库'})`}
          </span>
        </div>

        {/* Stem */}
        <p className="mt-4 whitespace-pre-wrap text-[15.5px] leading-[1.75] text-[#222222] sm:text-[16px]">
          {currentQuestion.stem}
        </p>

        {/* Options Area — Open Borderless Circular Letters */}
        <div className="mt-6">
          {(currentQuestion.type === 'single' || currentQuestion.type === 'multiple') && (
            <div className="space-y-3.5">
              {currentQuestion.options.map((opt) => {
                const isSelected = currentAnswer.selectedKeys.includes(opt.key);
                const stdAnswer = normalizeChoiceAnswer(currentQuestion.answer);
                const isCorrectOpt = stdAnswer.includes(opt.key);

                let circleClass = 'border-[#C9CDD4] bg-white text-[#646A73]';
                let textClass = 'text-[#333333]';
                let rowBg = 'hover:bg-[#F7F9FC]';

                if (!showResultFeedback && isSelected) {
                  circleClass = 'border-[#3A8BFF] bg-[#3A8BFF] text-white font-medium';
                  textClass = 'text-[#1D6BFF] font-medium';
                  rowBg = 'bg-[#F5F9FF]';
                } else if (showResultFeedback) {
                  rowBg = '';
                  if (isCorrectOpt && isSelected) {
                    circleClass = 'border-[#16A34A] bg-[#16A34A] text-white font-medium';
                    textClass = 'text-[#15803D] font-medium';
                  } else if (isCorrectOpt && !isSelected) {
                    circleClass =
                      'border-[#16A34A] border-dashed bg-[#F0FDF4] text-[#16A34A] font-medium';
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
                    disabled={showResultFeedback}
                    onClick={() => handleSelectOption(opt.key)}
                    className={`-mx-2 flex w-[calc(100%+1rem)] items-start gap-3.5 rounded-lg px-2 py-2 text-left transition disabled:cursor-default ${rowBg}`}
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center border text-[15px] transition ${
                        currentQuestion.type === 'multiple' ? 'rounded-[10px]' : 'rounded-full'
                      } ${circleClass}`}
                    >
                      {showResultFeedback && isCorrectOpt && isSelected ? (
                        <Check className="h-4 w-4 stroke-[2.5]" />
                      ) : showResultFeedback && !isCorrectOpt && isSelected ? (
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
              {currentQuestion.type === 'multiple' && !showResultFeedback && (
                <p className="pt-1 text-[12px] text-[#999999]">多选题：可选择多个选项</p>
              )}
            </div>
          )}

          {currentQuestion.type === 'judge' && (
            <div className="space-y-3.5">
              {(['正确', '错误'] as const).map((val, idx) => {
                const letter = idx === 0 ? 'A' : 'B';
                const isSelected = currentAnswer.selectedKeys.includes(val);
                const isCorrectOpt = currentQuestion.answer === val;

                let circleClass = 'border-[#C9CDD4] bg-white text-[#646A73]';
                let textClass = 'text-[#333333]';
                let rowBg = 'hover:bg-[#F7F9FC]';

                if (!showResultFeedback && isSelected) {
                  circleClass = 'border-[#3A8BFF] bg-[#3A8BFF] text-white font-medium';
                  textClass = 'text-[#1D6BFF] font-medium';
                  rowBg = 'bg-[#F5F9FF]';
                } else if (showResultFeedback) {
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
                    disabled={showResultFeedback}
                    onClick={() => handleSelectOption(val)}
                    className={`-mx-2 flex w-[calc(100%+1rem)] items-center gap-3.5 rounded-lg px-2 py-2 text-left transition disabled:cursor-default ${rowBg}`}
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-[15px] transition ${circleClass}`}
                    >
                      {showResultFeedback && isCorrectOpt ? (
                        <Check className="h-4 w-4 stroke-[2.5]" />
                      ) : showResultFeedback && isSelected && !isCorrectOpt ? (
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
                value={currentAnswer.shortInput}
                onChange={(e) => handleShortInputChange(e.target.value)}
                disabled={showResultFeedback}
                rows={4}
                placeholder={
                  isMock
                    ? '请输入你的作答内容（交卷后可对照参考答案自评得分）...'
                    : '在此输入你的作答要点（也可留空直接查看参考答案并自评）...'
                }
                className="w-full resize-none rounded-lg border border-[#DCDFE6] bg-[#FAFAFC] p-3.5 text-[14.5px] leading-relaxed text-[#222222] outline-none transition focus:border-[#3A8BFF] focus:bg-white disabled:opacity-75"
              />
            </div>
          )}
        </div>

        {/* Post-Submit Feedback (Practice Mode Only) */}
        {showResultFeedback && (
          <div className="mt-7 space-y-4 border-t border-[#F0F1F5] pt-6">
            {currentQuestion.type === 'short' && currentAnswer.selfGraded === null && (
              <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-4">
                <div className="text-[14px] font-medium text-[#92400E]">
                  请对照下方参考答案自评本次作答结果：
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleSelfGrade(currentQuestion.id, true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#16A34A] px-4 py-2.5 text-[14px] font-medium text-white transition hover:bg-[#15803D]"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    我答对了
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelfGrade(currentQuestion.id, false)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#F54A45] px-4 py-2.5 text-[14px] font-medium text-white transition hover:bg-[#DC2626]"
                  >
                    <XCircle className="h-4 w-4" />
                    答错了（加错题）
                  </button>
                </div>
              </div>
            )}

            {currentAnswer.isCorrect !== null && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className={`flex items-center gap-2 text-[15px] font-semibold ${
                    currentAnswer.isCorrect ? 'text-[#16A34A]' : 'text-[#F54A45]'
                  }`}
                >
                  {currentAnswer.isCorrect ? (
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

                <div className="flex items-center gap-2">
                  {!currentAnswer.isCorrect && (
                    <span className="rounded bg-[#FFF1F0] px-2 py-0.5 text-[12px] font-medium text-[#F54A45]">
                      已加入错题池
                    </span>
                  )}
                  {currentQuestion.inWrongPool && (
                    <button
                      type="button"
                      onClick={() => onMarkMastered(currentQuestion.id)}
                      className="rounded-md border border-[#86EFAC] bg-[#F0FDF4] px-2.5 py-1 text-[12px] font-medium text-[#15803D] transition hover:bg-[#DCFCE7]"
                    >
                      标记已掌握（移出错题）
                    </button>
                  )}
                </div>
              </div>
            )}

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
          </div>
        )}

        {/* Bottom Prev / Submit / Next Navigation Bar */}
        <div className="mt-8 flex items-center justify-between gap-2.5 border-t border-[#F0F1F5] pt-5">
          <button
            type="button"
            disabled={safeIndex === 0}
            onClick={() => handleNavigate(safeIndex - 1)}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#DCDFE6] bg-white px-4 py-2.5 text-[14px] font-medium text-[#333333] transition hover:bg-[#F7F8FA] disabled:cursor-not-allowed disabled:border-[#F0F1F5] disabled:text-[#C9CDD4]"
          >
            <ChevronLeft className="h-4 w-4" />
            上一题
          </button>

          <div className="flex flex-1 items-center justify-end gap-2.5">
            {!isMock && !currentAnswer.submitted && (
              <button
                type="button"
                onClick={() => handleSubmitPracticeQuestion()}
                disabled={
                  currentQuestion.type !== 'short' && currentAnswer.selectedKeys.length === 0
                }
                className="flex-1 rounded-lg bg-[#3A8BFF] px-5 py-2.5 text-[14.5px] font-medium text-white transition hover:bg-[#2573EB] disabled:cursor-not-allowed disabled:bg-[#D5E4FF] sm:flex-none sm:px-7"
              >
                {currentQuestion.type === 'short' ? '查看参考答案' : '提交答案'}
              </button>
            )}

            {isMock ? (
              isLastQuestion ? (
                <button
                  type="button"
                  onClick={() => setShowSubmitConfirm(true)}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#3A8BFF] px-6 py-2.5 text-[14.5px] font-medium text-white transition hover:bg-[#2573EB]"
                >
                  交卷评分
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleNavigate(safeIndex + 1)}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#3A8BFF] px-6 py-2.5 text-[14.5px] font-medium text-white transition hover:bg-[#2573EB]"
                >
                  下一题
                  <ChevronRight className="h-4 w-4" />
                </button>
              )
            ) : isLastQuestion ? (
              <button
                type="button"
                onClick={finalizePracticeRound}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-5 py-2.5 text-[14px] font-medium transition ${
                  currentAnswer.submitted
                    ? 'bg-[#3A8BFF] text-white hover:bg-[#2573EB]'
                    : 'border border-[#DCDFE6] bg-white text-[#333333] hover:bg-[#F7F8FA]'
                }`}
              >
                完成本轮
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleNavigate(safeIndex + 1)}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-5 py-2.5 text-[14px] font-medium transition ${
                  currentAnswer.submitted
                    ? 'bg-[#3A8BFF] text-white hover:bg-[#2573EB]'
                    : 'border border-[#DCDFE6] bg-white text-[#333333] hover:bg-[#F7F8FA]'
                }`}
              >
                下一题
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Answer Sheet Modal (答题卡) */}
      {showAnswerSheet && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 sm:items-center"
          onClick={() => setShowAnswerSheet(false)}
        >
          <div
            className="max-h-[78vh] w-full max-w-lg overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#F0F1F5] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <span className="h-4 w-1 rounded-[1px] bg-[#3A8BFF]" />
                <span className="text-[15px] font-semibold text-[#1F2329]">
                  答题卡 ({session.answeredCount}/{validDeckIds.length})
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
              {isMock ? (
                <>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#3A8BFF]" /> 已答{' '}
                    {session.answeredCount}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full border border-[#C9CDD4]" /> 未答{' '}
                    {unansweredCount}
                  </span>
                </>
              ) : (
                <>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#16A34A]" /> 答对{' '}
                    {session.correctCount}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#F54A45]" /> 答错{' '}
                    {session.wrongCount}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full border border-[#C9CDD4]" /> 未交{' '}
                    {unansweredCount}
                  </span>
                </>
              )}
            </div>

            <div className="grid max-h-[50vh] grid-cols-6 gap-2.5 overflow-y-auto p-5 sm:grid-cols-8">
              {validDeckIds.map((id, idx) => {
                const ans = session.answers[id];
                const isCurrent = idx === safeIndex;
                const hasMockChoice =
                  ans && (ans.selectedKeys.length > 0 || ans.shortInput.trim().length > 0);

                let cls = 'border-[#D9DCE3] bg-white text-[#646A73] hover:border-[#3A8BFF]';
                if (isMock) {
                  if (hasMockChoice) {
                    cls = 'border-[#93C5FD] bg-[#EBF3FF] text-[#1D6BFF] font-medium';
                  }
                } else if (ans?.submitted) {
                  if (ans.isCorrect === true) {
                    cls = 'border-[#16A34A] bg-[#ECFDF5] text-[#15803D] font-medium';
                  } else if (ans.isCorrect === false) {
                    cls = 'border-[#F54A45] bg-[#FFF1F0] text-[#DC2626] font-medium';
                  }
                }

                if (isCurrent) {
                  cls = 'border-[#3A8BFF] bg-[#3A8BFF] text-white font-semibold';
                }

                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleNavigate(idx)}
                    className={`flex h-10 w-10 items-center justify-center rounded-full border text-[13px] transition ${cls}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            {isMock && (
              <div className="border-t border-[#F0F1F5] px-5 py-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowAnswerSheet(false);
                    setShowSubmitConfirm(true);
                  }}
                  className="w-full rounded-lg bg-[#3A8BFF] py-2.5 text-[14px] font-medium text-white hover:bg-[#2573EB]"
                >
                  交卷并查看成绩
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mock Exam Submit Confirm Dialog */}
      {showSubmitConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
          onClick={() => setShowSubmitConfirm(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-[16px] font-semibold text-[#1F2329]">确认交卷？</h3>
            <p className="mt-2 text-[14px] leading-relaxed text-[#646A73]">
              当前已作答 <strong className="text-[#1F2329]">{session.answeredCount}</strong> /{' '}
              {validDeckIds.length} 题
              {unansweredCount > 0 ? (
                <>
                  ，还有 <strong className="text-[#F54A45]">{unansweredCount}</strong> 题未作答
                </>
              ) : (
                '，已全部作答完成'
              )}
              。交卷后将立即计分并把错题收录到错题池。
            </p>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowSubmitConfirm(false)}
                className="rounded-lg border border-[#DCDFE6] px-4 py-2 text-[13.5px] text-[#646A73] hover:bg-[#F7F8FA]"
              >
                继续答题
              </button>
              <button
                type="button"
                onClick={() => finalizeMockExam()}
                className="rounded-lg bg-[#3A8BFF] px-5 py-2 text-[13.5px] font-medium text-white hover:bg-[#2573EB]"
              >
                确认交卷
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
