import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Play,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  QUESTION_TYPE_LABELS,
  type Question,
  type QuestionBank,
  type QuestionType,
} from '../types';
import { formatRelativeTime } from '../utils/questionUtils';

interface WrongPoolViewProps {
  banks: QuestionBank[];
  questions: Question[];
  onStartWrongPractice: (bankId: string) => void;
  onMarkMastered: (questionId: string) => void;
  onRestoreToWrongPool: (questionId: string) => void;
}

type PoolTab = 'active' | 'mastered';
type SortBy = 'recent' | 'count';

export const WrongPoolView: React.FC<WrongPoolViewProps> = ({
  banks,
  questions,
  onStartWrongPractice,
  onMarkMastered,
  onRestoreToWrongPool,
}) => {
  const [tab, setTab] = useState<PoolTab>('active');
  const [bankFilter, setBankFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | QuestionType>('all');
  const [sortBy, setSortBy] = useState<SortBy>('recent');
  const [query, setQuery] = useState('');
  const [expandAll, setExpandAll] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const bankNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of banks) map.set(b.id, b.name);
    return map;
  }, [banks]);

  const activeWrongList = useMemo(
    () => questions.filter((q) => q.inWrongPool),
    [questions]
  );

  const masteredList = useMemo(
    () => questions.filter((q) => !q.inWrongPool && q.everWrong),
    [questions]
  );

  const scopedActiveCount = useMemo(
    () =>
      activeWrongList.filter((q) => bankFilter === 'all' || q.bankId === bankFilter).length,
    [activeWrongList, bankFilter]
  );

  const filteredList = useMemo(() => {
    const base = tab === 'active' ? activeWrongList : masteredList;
    const kw = query.trim().toLowerCase();
    return base
      .filter((q) => {
        if (bankFilter !== 'all' && q.bankId !== bankFilter) return false;
        if (typeFilter !== 'all' && q.type !== typeFilter) return false;
        if (kw) {
          const hay = `${q.stem} ${q.answer} ${q.explanation} ${q.options.map((o) => o.text).join(' ')}`.toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'count') {
          if (b.wrongCount !== a.wrongCount) return b.wrongCount - a.wrongCount;
          return (b.lastWrongAt ?? 0) - (a.lastWrongAt ?? 0);
        }
        return (b.lastWrongAt ?? b.masteredAt ?? 0) - (a.lastWrongAt ?? a.masteredAt ?? 0);
      });
  }, [tab, activeWrongList, masteredList, bankFilter, typeFilter, query, sortBy]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !(prev[id] ?? expandAll) }));
  };

  const totalEverWrong = activeWrongList.length + masteredList.length;
  const masteredRate =
    totalEverWrong > 0 ? Math.round((masteredList.length / totalEverWrong) * 100) : 0;

  return (
    <div className="pb-20 sm:pb-8">
      {/* Header & Filters */}
      <div className="border-b border-[#EBECEF] bg-white px-4 py-4 sm:rounded-t-lg sm:border sm:px-8 sm:py-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-[18px] w-[4px] rounded-[1px] bg-[#3A8BFF]" />
              <h2 className="text-[17px] font-semibold text-[#1F2329]">错题池</h2>
              <span className="text-[13px] text-[#999999]">
                (待攻克 {activeWrongList.length} · 已掌握 {masteredList.length}
                {totalEverWrong > 0 ? ` · ${masteredRate}%` : ''})
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={scopedActiveCount === 0}
            onClick={() => onStartWrongPractice(bankFilter)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#3A8BFF] px-5 py-2.5 text-[14px] font-medium text-white transition hover:bg-[#2573EB] disabled:cursor-not-allowed disabled:bg-[#D5E4FF]"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            只刷错题 ({scopedActiveCount})
          </button>
        </div>

        {/* Sub-tabs & Expand All */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#F4F5F7] pt-3">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setTab('active')}
              className={`relative pb-1 text-[14px] font-medium transition ${
                tab === 'active' ? 'text-[#3A8BFF]' : 'text-[#646A73] hover:text-[#1F2329]'
              }`}
            >
              待攻克 ({activeWrongList.length})
              {tab === 'active' && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#3A8BFF]" />
              )}
            </button>
            <button
              onClick={() => setTab('mastered')}
              className={`relative pb-1 text-[14px] font-medium transition ${
                tab === 'mastered' ? 'text-[#3A8BFF]' : 'text-[#646A73] hover:text-[#1F2329]'
              }`}
            >
              已掌握 ({masteredList.length})
              {tab === 'mastered' && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#3A8BFF]" />
              )}
            </button>
          </div>

          <button
            onClick={() => {
              const next = !expandAll;
              setExpandAll(next);
              setExpandedIds({});
            }}
            className="inline-flex items-center gap-1 text-[13px] text-[#3A8BFF] hover:opacity-80"
          >
            {expandAll ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {expandAll ? '收起全部解析' : '展开全部解析'}
          </button>
        </div>

        {/* Filter Controls */}
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-12">
          <div className="relative sm:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#999999]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索错题题干或解析..."
              className="w-full rounded-md border border-[#E5E6EB] bg-[#F9FAFB] py-1.5 pl-9 pr-3 text-[13px] text-[#1F2329] outline-none focus:border-[#3A8BFF] focus:bg-white"
            />
          </div>
          <select
            value={bankFilter}
            onChange={(e) => setBankFilter(e.target.value)}
            className="rounded-md border border-[#E5E6EB] bg-[#F9FAFB] px-2.5 py-1.5 text-[13px] text-[#333333] outline-none focus:border-[#3A8BFF] sm:col-span-3"
          >
            <option value="all">全部题库</option>
            {banks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | QuestionType)}
            className="rounded-md border border-[#E5E6EB] bg-[#F9FAFB] px-2.5 py-1.5 text-[13px] text-[#333333] outline-none focus:border-[#3A8BFF] sm:col-span-2"
          >
            <option value="all">全部题型</option>
            <option value="single">单选题</option>
            <option value="multiple">多选题</option>
            <option value="judge">判断题</option>
            <option value="short">填空/简答</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortBy)}
            className="rounded-md border border-[#E5E6EB] bg-[#F9FAFB] px-2.5 py-1.5 text-[13px] text-[#333333] outline-none focus:border-[#3A8BFF] sm:col-span-2"
          >
            <option value="recent">最近做错</option>
            <option value="count">错次最多</option>
          </select>
        </div>
      </div>

      {/* Questions List (Separated cleanly just like Screenshot 1 & 2) */}
      {filteredList.length === 0 ? (
        <div className="bg-white px-6 py-14 text-center sm:rounded-b-lg sm:border sm:border-t-0 sm:border-[#EBECEF]">
          <p className="text-[15px] font-medium text-[#333333]">
            {tab === 'active'
              ? activeWrongList.length === 0
                ? '错题池暂无题目'
                : '没有符合筛选条件的错题'
              : '还没有已掌握的错题记录'}
          </p>
          <p className="mt-1.5 text-[13px] text-[#8C95A4]">
            {tab === 'active'
              ? '刷题时做错的题目会自动收录到这里，方便考前专项复习。'
              : '标记已掌握的错题会归档在此，随时可移回错题池。'}
          </p>
        </div>
      ) : (
        <div className="divide-y-8 divide-[#F4F5F7] sm:divide-y sm:divide-[#EBECEF] sm:overflow-hidden sm:rounded-b-lg sm:border sm:border-t-0 sm:border-[#EBECEF]">
          {filteredList.map((q, idx) => {
            const isExpanded = expandedIds[q.id] ?? expandAll;
            return (
              <div key={q.id} className="bg-white px-5 py-5 sm:px-8 sm:py-6">
                {/* Signature Header Row: | 1.单选题 (错2次 · 题库名) */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="h-[16px] w-[4px] shrink-0 rounded-[1px] bg-[#3A8BFF]" />
                    <span className="text-[16px] font-semibold text-[#1F2329]">
                      {idx + 1}.{QUESTION_TYPE_LABELS[q.type]}
                    </span>
                    <span className="text-[12.5px] text-[#F54A45]">错 {q.wrongCount} 次</span>
                    <span className="text-[12.5px] text-[#999999]">
                      ({bankNameMap.get(q.bankId) ?? '默认题库'} ·{' '}
                      {formatRelativeTime(q.lastWrongAt)})
                    </span>
                  </div>

                  {tab === 'active' ? (
                    <button
                      type="button"
                      onClick={() => onMarkMastered(q.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-[#86EFAC] bg-[#F0FDF4] px-3 py-1 text-[12.5px] font-medium text-[#15803D] transition hover:bg-[#DCFCE7]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      标记已掌握
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRestoreToWrongPool(q.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-[#DCDFE6] bg-white px-3 py-1 text-[12.5px] text-[#646A73] transition hover:bg-[#F7F8FA]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      移回错题池
                    </button>
                  )}
                </div>

                {/* Stem */}
                <p className="mt-3.5 whitespace-pre-wrap text-[15px] leading-[1.7] text-[#222222]">
                  {q.stem}
                </p>

                {/* Options displayed cleanly in signature circle style when expanded */}
                {isExpanded && (
                  <div className="mt-4 space-y-4">
                    {q.options.length > 0 && q.type !== 'judge' && (
                      <div className="space-y-2.5">
                        {q.options.map((opt) => (
                          <div key={opt.key} className="flex items-start gap-3">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#C9CDD4] text-[13px] text-[#646A73]">
                              {opt.key}
                            </span>
                            <span className="pt-0.5 text-[14px] leading-relaxed text-[#333333]">
                              {opt.text}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="rounded-lg bg-[#F8F9FB] px-4 py-3 text-[13.5px]">
                      <div>
                        <span className="text-[#646A73]">正确答案：</span>
                        <span className="whitespace-pre-wrap font-semibold text-[#16A34A]">
                          {q.answer}
                        </span>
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
                )}

                <button
                  type="button"
                  onClick={() => toggleExpand(q.id)}
                  className="mt-3 inline-flex items-center gap-1 text-[13px] text-[#3A8BFF] hover:opacity-80"
                >
                  {isExpanded ? (
                    <>
                      收起解析 <ChevronUp className="h-3.5 w-3.5" />
                    </>
                  ) : (
                    <>
                      查看选项与解析 <ChevronDown className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
