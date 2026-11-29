'use client';

import Link from 'next/link';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { ListCardSkeleton, LoadError, SetLoadError } from '@/components/loading';
import { GoForExamCta } from '@/components/marketing/go-for-exam-cta';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { SearchField } from '@/components/ui/search-field';
import { Skeleton } from '@/components/ui/skeleton';
import { PublicMcqCard } from '@/components/marketing/public-mcq-card';
import { getPublicQuestionSet, listPublicSetQuestions } from '@/lib/api/public-questions';
import { useDebouncedValue } from '@/lib/hooks/use-debounced-value';
import { AnswerVisibilityToggle } from './answer-visibility-toggle';
import { ExamInfoCard } from './exam-info-card';
import { useAnswerVisibility } from './use-answer-visibility';
import { LockedContent } from '@/components/access/locked-content';
import { isContentLockedError } from '@/lib/api/billing';
import { useMetaViewContent } from '@/lib/analytics/use-meta-view-content';
import { cn } from '@/lib/utils';

type Props = {
  setId: string;
  className?: string;
  /** Listing root for back navigation. Marketing default; learner uses `/preli-questions`. */
  basePath?: string;
  /** Hide homepage marketing CTAs when nested in the learner shell. */
  embedded?: boolean;
};

export function PublicQuestionSetView({
  setId,
  className,
  basePath = '/preli-question-bank',
  embedded = false,
}: Props) {
  const bankRoot = basePath.replace(/\/$/, '') || '/preli-question-bank';
  const [qInput, setQInput] = useState('');
  const q = useDebouncedValue(qInput.trim(), 350);

  const setQry = useQuery({
    queryKey: ['public-question-set', setId],
    queryFn: () => getPublicQuestionSet(setId),
  });

  const list = useInfiniteQuery({
    queryKey: ['public-set-questions', setId, q],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      listPublicSetQuestions(setId, {
        cursor: pageParam,
        limit: 20,
        q: q || undefined,
      }),
    getNextPageParam: (last) => last.pagination?.nextCursor ?? undefined,
    // DEC-060: a locked set's questions are refused by the API — don't ask.
    enabled: Boolean(setQry.data) && !setQry.data?.locked,
  });

  const items = list.data?.pages.flatMap((p) => p.data) ?? [];
  const locked = Boolean(setQry.data?.locked) || isContentLockedError(list.error);
  // Meta Pixel: the set detail loaded (success path only — not while loading / on errors).
  useMetaViewContent(setQry.data ? setId : null, {
    content_ids: [setId],
    content_type: 'product',
    content_name: setQry.data?.title,
    content_category: 'preli_question_set',
  });
  const visibility = useAnswerVisibility();
  const individualMode = visibility.mode === 'hide-all';

  return (
    <div className={cn('space-y-6', className)}>
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={bankRoot}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--muted-strong)] hover:text-[var(--highlight)]"
        >
          <ArrowLeft className="size-4" aria-hidden />
          All question sets
        </Link>
      </div>

      {embedded ? null : <GoForExamCta compact />}

      {setQry.isLoading ? (
        <div className="space-y-3 rounded-[1rem] border border-[var(--line)] bg-[var(--bg-elevated)] px-5 py-5 shadow-[var(--shadow-sm)]">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-8 w-2/3 max-w-lg" />
        </div>
      ) : null}
      {setQry.isError ? (
        <SetLoadError
          error={setQry.error}
          notFoundMessage="Question set not found or has no published questions."
          onRetry={() => void setQry.refetch()}
        />
      ) : null}
      {setQry.data ? (
        <header className="space-y-3 border-b border-[var(--line)] pb-5">
          <p className="text-[0.6875rem] font-semibold tracking-[0.14em] text-[var(--muted)] uppercase">
            Question set
          </p>
          <h1 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight text-[var(--ink)]">
            {setQry.data.title}
          </h1>
          {setQry.data.sheetPreamble ? <ExamInfoCard preamble={setQry.data.sheetPreamble} /> : null}
        </header>
      ) : null}

      {locked && setQry.data ? <LockedContent title={setQry.data.title} /> : null}

      {setQry.data && !locked ? (
        <>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <AnswerVisibilityToggle mode={visibility.mode} onChange={visibility.setMode} />
            <SearchField
              value={qInput}
              onChange={setQInput}
              placeholder="Search in this set…"
              aria-label="Search in this set"
              className="min-w-0 flex-1 lg:max-w-md"
            />
          </div>

          {list.isLoading ? <ListCardSkeleton rows={3} rowClassName="min-h-56 py-6" /> : null}

          {list.isError ? (
            <LoadError
              message="Could not load questions for this set."
              onRetry={() => void list.refetch()}
            />
          ) : null}

          {!list.isLoading && !list.isError && items.length === 0 ? (
            <EmptyState
              align="center"
              title="No matching questions"
              description="No questions match your search in this set."
            />
          ) : null}

          <ul className="space-y-4">
            {items.map((item, index) => {
              const prevSection = index > 0 ? items[index - 1]?.sectionTitle : null;
              const showSection = Boolean(item.sectionTitle) && item.sectionTitle !== prevSection;
              return (
                <li key={item.id} className="space-y-3">
                  {showSection ? (
                    <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-muted)] px-4 py-2.5">
                      <p className="font-display text-sm font-bold tracking-tight text-[var(--ink)]">
                        {item.sectionTitle}
                      </p>
                    </div>
                  ) : null}
                  <PublicMcqCard
                    question={item}
                    answerVisible={visibility.isAnswerVisible(item.id)}
                    allowIndividualToggle={individualMode}
                    onToggleAnswer={() => visibility.toggleQuestion(item.id)}
                  />
                </li>
              );
            })}
          </ul>

          {list.hasNextPage ? (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="outline"
                className="cursor-pointer"
                disabled={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                {list.isFetchingNextPage ? 'Loading…' : 'Load more questions'}
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
