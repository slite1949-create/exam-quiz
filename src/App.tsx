import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Flame, Upload } from 'lucide-react';
import { ImportAndBanksView } from './components/ImportAndBanksView';
import { PracticeView, type PracticeMode } from './components/PracticeView';
import { WrongPoolView } from './components/WrongPoolView';
import { DEMO_BANK_NAME, DEMO_QUESTIONS } from './data/demoQuestions';
import { DEFAULT_SETTINGS, loadAppState, saveFullState } from './db/storage';
import type {
  AppSettings,
  BackupPayload,
  DraftQuestion,
  ImportSummary,
  Question,
  QuestionBank,
} from './types';
import { triggerBlobDownload } from './utils/parsers';
import { computeFingerprint, createQuestionFromDraft, generateId } from './utils/questionUtils';

type NavTab = 'practice' | 'wrong' | 'import';

interface ToastState {
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
}

export function App() {
  const [hydrated, setHydrated] = useState(false);
  const [banks, setBanks] = useState<QuestionBank[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [activeTab, setActiveTab] = useState<NavTab>('practice');
  const [practiceMode, setPracticeMode] = useState<PracticeMode>('all');
  const [selectedBankId, setSelectedBankId] = useState<string>('all');

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((next: ToastState) => {
    setToast(next);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3400);
  }, []);

  useEffect(() => {
    let active = true;
    loadAppState().then((state) => {
      if (!active) return;
      setBanks(state.banks);
      setQuestions(state.questions);
      setSettings(state.settings);
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void saveFullState({ banks, questions, settings });
  }, [hydrated, banks, questions, settings]);

  const totalWrongCount = useMemo(
    () => questions.filter((q) => q.inWrongPool).length,
    [questions]
  );

  const currentBankTitle = useMemo(() => {
    if (activeTab === 'wrong') return '错题本';
    if (activeTab === 'import') return '题库导入与管理';
    if (selectedBankId === 'all') {
      return practiceMode === 'wrong' ? '全部题库（只刷错题）' : '期末随机刷题';
    }
    const found = banks.find((b) => b.id === selectedBankId);
    const name = found?.name ?? '期末随机刷题';
    return practiceMode === 'wrong' ? `${name}（错题）` : name;
  }, [activeTab, selectedBankId, banks, practiceMode]);

  const handleCommitImport = useCallback(
    (params: {
      drafts: DraftQuestion[];
      invalidCount: number;
      targetBankId: string | 'new';
      newBankName: string;
      dedupeAcrossAllBanks: boolean;
    }): ImportSummary => {
      const now = Date.now();
      let bankId = params.targetBankId;
      let bankName = params.newBankName.trim() || '导入题库';

      if (bankId === 'new') {
        const existingSameName = banks.find((b) => b.name === bankName);
        if (existingSameName) {
          bankId = existingSameName.id;
          bankName = existingSameName.name;
          setBanks((prev) =>
            prev.map((b) => (b.id === bankId ? { ...b, updatedAt: now } : b))
          );
        } else {
          const created: QuestionBank = {
            id: generateId('bank'),
            name: bankName,
            createdAt: now,
            updatedAt: now,
          };
          bankId = created.id;
          setBanks((prev) => [created, ...prev]);
        }
      } else {
        const target = banks.find((b) => b.id === bankId);
        bankName = target?.name ?? bankName;
        setBanks((prev) =>
          prev.map((b) => (b.id === bankId ? { ...b, updatedAt: now } : b))
        );
      }

      const existingFingerprints = new Set(
        questions
          .filter((q) => params.dedupeAcrossAllBanks || q.bankId === bankId)
          .map((q) => q.fingerprint)
      );

      const newQuestions: Question[] = [];
      let duplicates = 0;

      for (const draft of params.drafts) {
        const fp = computeFingerprint(draft.stem, draft.options);
        if (existingFingerprints.has(fp)) {
          duplicates++;
          continue;
        }
        existingFingerprints.add(fp);
        newQuestions.push(createQuestionFromDraft(draft, bankId));
      }

      if (newQuestions.length > 0) {
        setQuestions((prev) => [...prev, ...newQuestions]);
      }

      showToast({
        message: `导入完成：新增 ${newQuestions.length} 题${
          duplicates > 0 ? `，去重 ${duplicates} 题` : ''
        }`,
      });

      return {
        added: newQuestions.length,
        duplicates,
        invalid: params.invalidCount,
        bankName,
      };
    },
    [banks, questions, showToast]
  );

  const handleLoadDemo = useCallback(() => {
    const summary = handleCommitImport({
      drafts: DEMO_QUESTIONS,
      invalidCount: 0,
      targetBankId: 'new',
      newBankName: DEMO_BANK_NAME,
      dedupeAcrossAllBanks: false,
    });
    setActiveTab('practice');
    setPracticeMode('all');
    if (summary.added === 0) {
      showToast({ message: '示例题库已在本地，直接开始刷题吧！' });
    }
  }, [handleCommitImport, showToast]);

  const handleRecordAnswer = useCallback((questionId: string, isCorrect: boolean) => {
    const now = Date.now();
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== questionId) return q;
        if (isCorrect) {
          return {
            ...q,
            attemptCount: q.attemptCount + 1,
            correctCount: q.correctCount + 1,
            lastAnsweredAt: now,
          };
        }
        return {
          ...q,
          attemptCount: q.attemptCount + 1,
          wrongCount: q.wrongCount + 1,
          inWrongPool: true,
          everWrong: true,
          lastAnsweredAt: now,
          lastWrongAt: now,
        };
      })
    );
  }, []);

  const handleMarkMastered = useCallback(
    (questionId: string) => {
      const now = Date.now();
      setQuestions((prev) =>
        prev.map((q) =>
          q.id === questionId ? { ...q, inWrongPool: false, masteredAt: now } : q
        )
      );
      showToast({
        message: '已标记掌握，移出错题池',
        undoLabel: '撤销',
        onUndo: () => {
          setQuestions((prev) =>
            prev.map((q) => (q.id === questionId ? { ...q, inWrongPool: true } : q))
          );
          setToast(null);
        },
      });
    },
    [showToast]
  );

  const handleRestoreToWrongPool = useCallback(
    (questionId: string) => {
      setQuestions((prev) =>
        prev.map((q) =>
          q.id === questionId ? { ...q, inWrongPool: true, everWrong: true } : q
        )
      );
      showToast({ message: '已移回错题池' });
    },
    [showToast]
  );

  const handleDeleteBank = useCallback(
    (bankId: string) => {
      setBanks((prev) => prev.filter((b) => b.id !== bankId));
      setQuestions((prev) => prev.filter((q) => q.bankId !== bankId));
      if (selectedBankId === bankId) {
        setSelectedBankId('all');
      }
      showToast({ message: '已删除题库' });
    },
    [selectedBankId, showToast]
  );

  const handleRenameBank = useCallback(
    (bankId: string, newName: string) => {
      setBanks((prev) =>
        prev.map((b) => (b.id === bankId ? { ...b, name: newName, updatedAt: Date.now() } : b))
      );
      showToast({ message: '题库名称已更新' });
    },
    [showToast]
  );

  const handleDeleteQuestion = useCallback(
    (questionId: string) => {
      setQuestions((prev) => prev.filter((q) => q.id !== questionId));
      showToast({ message: '已删除该题目' });
    },
    [showToast]
  );

  const handleExportBackup = useCallback(() => {
    const payload: BackupPayload = {
      version: 1,
      exportedAt: Date.now(),
      banks,
      questions,
      settings,
    };
    const dateStr = new Date().toISOString().slice(0, 10);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    triggerBlobDownload(blob, `期末刷题备份_${dateStr}.json`);
    showToast({ message: '完整备份已导出 (.json)' });
  }, [banks, questions, settings, showToast]);

  const handleRestoreBackup = useCallback(
    (payload: BackupPayload, mode: 'replace' | 'merge') => {
      if (mode === 'replace') {
        setBanks(payload.banks);
        setQuestions(payload.questions);
        if (payload.settings) {
          setSettings({ ...DEFAULT_SETTINGS, ...payload.settings });
        }
        setSelectedBankId('all');
        showToast({
          message: `已完整恢复 ${payload.banks.length} 个题库、${payload.questions.length} 道题目`,
        });
        return;
      }

      const bankNameToId = new Map(banks.map((b) => [b.name, b.id]));
      const incomingIdToTargetId = new Map<string, string>();
      const addedBanks: QuestionBank[] = [];

      for (const b of payload.banks) {
        const existingId = bankNameToId.get(b.name);
        if (existingId) {
          incomingIdToTargetId.set(b.id, existingId);
        } else {
          const newId = generateId('bank');
          incomingIdToTargetId.set(b.id, newId);
          bankNameToId.set(b.name, newId);
          addedBanks.push({ ...b, id: newId });
        }
      }

      const existingFp = new Set(questions.map((q) => `${q.bankId}::${q.fingerprint}`));
      const addedQuestions: Question[] = [];
      for (const q of payload.questions) {
        const mappedBankId = incomingIdToTargetId.get(q.bankId) ?? addedBanks[0]?.id ?? banks[0]?.id;
        if (!mappedBankId) continue;
        const fp = q.fingerprint || computeFingerprint(q.stem, q.options);
        const key = `${mappedBankId}::${fp}`;
        if (existingFp.has(key)) continue;
        existingFp.add(key);
        addedQuestions.push({
          ...q,
          id: generateId('q'),
          bankId: mappedBankId,
          fingerprint: fp,
        });
      }

      if (addedBanks.length > 0) setBanks((prev) => [...addedBanks, ...prev]);
      if (addedQuestions.length > 0) setQuestions((prev) => [...prev, ...addedQuestions]);

      showToast({
        message: `合并完成：新增 ${addedQuestions.length} 道题目`,
      });
    },
    [banks, questions, showToast]
  );

  const handleClearAll = useCallback(() => {
    setBanks([]);
    setQuestions([]);
    setSelectedBankId('all');
    setPracticeMode('all');
    showToast({ message: '已清空全部本地数据' });
  }, [showToast]);

  const handleUpdateSettings = useCallback((partial: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const navItems: { id: NavTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'practice', label: '刷题', icon: <BookOpen className="h-[18px] w-[18px]" /> },
    {
      id: 'wrong',
      label: '错题本',
      icon: <Flame className="h-[18px] w-[18px]" />,
      badge: totalWrongCount,
    },
    { id: 'import', label: '题库导入', icon: <Upload className="h-[18px] w-[18px]" /> },
  ];

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-[#1F2329]">
      {/* Clean Pure-White Top Header (Learning-Platform Style) */}
      <header className="sticky top-0 z-30 border-b border-[#EBECEF] bg-white">
        <div className="mx-auto flex h-13 max-w-4xl items-center justify-between px-4 sm:h-14 sm:px-6">
          {/* Mobile centered title / Desktop left title */}
          <button
            type="button"
            onClick={() => setActiveTab('practice')}
            className="flex min-w-0 items-center gap-2 text-left"
          >
            <span className="h-4 w-1 shrink-0 rounded-[1px] bg-[#3A8BFF] sm:h-[18px]" />
            <span className="truncate text-[16px] font-semibold text-[#1F2329] sm:text-[17px]">
              {currentBankTitle}
            </span>
          </button>

          {/* Desktop Clean Underline Tabs */}
          <nav className="hidden h-full items-center gap-6 sm:flex">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative flex h-full items-center gap-1.5 px-1 text-[14px] font-medium transition ${
                    active ? 'text-[#3A8BFF]' : 'text-[#646A73] hover:text-[#1F2329]'
                  }`}
                >
                  {item.label}
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[11px] leading-none font-medium ${
                        active ? 'bg-[#EBF3FF] text-[#3A8BFF]' : 'bg-[#FFF1F0] text-[#F54A45]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-[#3A8BFF]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Mobile compact right total */}
          <span className="shrink-0 text-xs text-[#8C95A4] sm:hidden">
            共 {questions.length} 题
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-4xl sm:px-6 sm:py-4">
        {!hydrated ? (
          <div className="bg-white py-24 text-center text-sm text-[#8C95A4]">正在加载本地题库...</div>
        ) : (
          <>
            {activeTab === 'practice' && (
              <PracticeView
                banks={banks}
                questions={questions}
                settings={settings}
                mode={practiceMode}
                selectedBankId={selectedBankId}
                onModeChange={setPracticeMode}
                onBankChange={setSelectedBankId}
                onUpdateSettings={handleUpdateSettings}
                onRecordAnswer={handleRecordAnswer}
                onMarkMastered={handleMarkMastered}
                onGoImport={() => setActiveTab('import')}
                onLoadDemo={handleLoadDemo}
              />
            )}

            {activeTab === 'wrong' && (
              <WrongPoolView
                banks={banks}
                questions={questions}
                onStartWrongPractice={(bankId) => {
                  setSelectedBankId(bankId);
                  setPracticeMode('wrong');
                  setActiveTab('practice');
                }}
                onMarkMastered={handleMarkMastered}
                onRestoreToWrongPool={handleRestoreToWrongPool}
              />
            )}

            {activeTab === 'import' && (
              <ImportAndBanksView
                banks={banks}
                questions={questions}
                onCommitImport={handleCommitImport}
                onRestoreBackup={handleRestoreBackup}
                onExportBackup={handleExportBackup}
                onDeleteBank={handleDeleteBank}
                onRenameBank={handleRenameBank}
                onDeleteQuestion={handleDeleteQuestion}
                onStartBankPractice={(bankId) => {
                  setSelectedBankId(bankId);
                  setPracticeMode('all');
                  setActiveTab('practice');
                }}
                onLoadDemo={handleLoadDemo}
                onClearAll={handleClearAll}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Clean Bottom Navigation */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-[#EBECEF] bg-white sm:hidden">
        <div className="grid grid-cols-3 pt-1.5">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium transition ${
                  active ? 'text-[#3A8BFF]' : 'text-[#8C95A4]'
                }`}
              >
                <div className="relative">
                  {item.icon}
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="absolute -right-3 -top-1.5 min-w-[16px] rounded-full bg-[#F54A45] px-1 text-center text-[10px] leading-4 font-medium text-white">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </div>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 sm:bottom-6">
          <div className="flex items-center gap-3 rounded-lg bg-[#1F2329]/95 px-4 py-2.5 text-sm text-white shadow-lg">
            <span>{toast.message}</span>
            {toast.undoLabel && toast.onUndo && (
              <button
                type="button"
                onClick={toast.onUndo}
                className="text-xs font-semibold text-[#66A6FF] hover:underline"
              >
                {toast.undoLabel}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
