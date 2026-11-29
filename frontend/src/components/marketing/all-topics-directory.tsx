'use client';

import Link from 'next/link';
import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import type { HomepageIconKey } from '@your-academy/shared';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { DirectoryPageShell } from '@/components/marketing/directory-page-shell';
import { DirectoryTileGridSkeleton } from '@/components/marketing/directory-tile-grid-skeleton';
import { HomepageTileCard } from '@/components/marketing/homepage-tile-card';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonRegion } from '@/components/ui/skeleton';
import { TopicSetList } from '@/features/topic-base/topic-set-list';
import {
  fetchPublicCategories,
  publicCategoriesQueryKey,
} from '@/lib/api/categories';
import type { CategoryLeaf, CategoryNode } from '@/lib/api/types';
import { ALL_TOPICS_PATH, guessHomepageIconKey } from '@/lib/homepage-tile-links';
import { cn } from '@/lib/utils';

type Props = {
  heading?: string;
  breadcrumbLabel?: string;
  /** Explorer root path. Marketing default; learner uses `/topics`. */
  basePath?: string;
  /** Collection question view root. Marketing default; learner uses `/topics/sets`. */
  setBasePath?: string;
  /** Skip marketing chrome when nested under the learner PageHeader. */
  embedded?: boolean;
};

type FolderTile = {
  id: string;
  name: string;
  iconKey: HomepageIconKey;
  href: string;
};

function asIcon(key: string | null | undefined, fallbackName: string): HomepageIconKey {
  return (key || guessHomepageIconKey(fallbackName)) as HomepageIconKey;
}

function childCount(node: CategoryLeaf | CategoryNode): number {
  return node.children?.length ?? 0;
}

function explorerHref(
  root: string,
  opts?: {
    categoryId?: string | null;
    subcategoryId?: string | null;
    childCategoryId?: string | null;
    grandChildCategoryId?: string | null;
  },
): string {
  const sp = new URLSearchParams();
  if (opts?.categoryId) sp.set('categoryId', opts.categoryId);
  if (opts?.subcategoryId) sp.set('subcategoryId', opts.subcategoryId);
  if (opts?.childCategoryId) sp.set('childCategoryId', opts.childCategoryId);
  if (opts?.grandChildCategoryId) sp.set('grandChildCategoryId', opts.grandChildCategoryId);
  const q = sp.toString();
  return q ? `${root}?${q}` : root;
}

/**
 * Folder-style Topic Base explorer (DEC-042):
 * Category → Sub Category → Child Category → Grandchild Category.
 * Title-first sets appear only on leaf Sub/Child/Grandchild folders with uploads.
 */
export function AllTopicsDirectory({
  heading = 'All Topics',
  breadcrumbLabel = 'Topic Base Question Analysis',
  basePath = ALL_TOPICS_PATH,
  setBasePath = '/topic-base/sets',
  embedded = false,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const topicsRoot = basePath.replace(/\/$/, '') || ALL_TOPICS_PATH;
  const setRoot = setBasePath.replace(/\/$/, '') || '/topic-base/sets';

  const categoryId = searchParams.get('categoryId')?.trim() || '';
  const subcategoryId = searchParams.get('subcategoryId')?.trim() || '';
  const childCategoryId = searchParams.get('childCategoryId')?.trim() || '';
  const grandChildCategoryId = searchParams.get('grandChildCategoryId')?.trim() || '';

  const tree = useQuery({
    queryKey: publicCategoriesQueryKey('TOPIC'),
    queryFn: () => fetchPublicCategories('TOPIC'),
    staleTime: 60_000,
  });

  const roots = tree.data ?? [];

  const selectedCategory = useMemo(
    () => roots.find((r) => r.id === categoryId) ?? null,
    [roots, categoryId],
  );
  const selectedSubcategory = useMemo(
    () => selectedCategory?.children?.find((s) => s.id === subcategoryId) ?? null,
    [selectedCategory, subcategoryId],
  );
  const selectedChild = useMemo(
    () => selectedSubcategory?.children?.find((c) => c.id === childCategoryId) ?? null,
    [selectedSubcategory, childCategoryId],
  );
  const selectedGrandChild = useMemo(
    () => selectedChild?.children?.find((c) => c.id === grandChildCategoryId) ?? null,
    [selectedChild, grandChildCategoryId],
  );

  const activeFolderName =
    selectedGrandChild?.name ||
    selectedChild?.name ||
    selectedSubcategory?.name ||
    selectedCategory?.name ||
    null;

  const folderTiles: FolderTile[] = useMemo(() => {
    if (!categoryId) {
      return roots.map((root) => ({
        id: root.id,
        name: root.name,
        iconKey: asIcon(root.iconKey, root.name),
        href: explorerHref(topicsRoot, { categoryId: root.id }),
      }));
    }
    if (selectedCategory && !subcategoryId) {
      return (selectedCategory.children ?? []).map((sub) => ({
        id: sub.id,
        name: sub.name,
        iconKey: asIcon(sub.iconKey || selectedCategory.iconKey, sub.name),
        href: explorerHref(topicsRoot, {
          categoryId: selectedCategory.id,
          subcategoryId: sub.id,
        }),
      }));
    }
    if (selectedCategory && selectedSubcategory && !childCategoryId) {
      return (selectedSubcategory.children ?? []).map((child) => ({
        id: child.id,
        name: child.name,
        iconKey: asIcon(
          child.iconKey || selectedSubcategory.iconKey || selectedCategory.iconKey,
          child.name,
        ),
        href: explorerHref(topicsRoot, {
          categoryId: selectedCategory.id,
          subcategoryId: selectedSubcategory.id,
          childCategoryId: child.id,
        }),
      }));
    }
    if (selectedCategory && selectedSubcategory && selectedChild && !grandChildCategoryId) {
      return (selectedChild.children ?? []).map((grandChild) => ({
        id: grandChild.id,
        name: grandChild.name,
        iconKey: asIcon(
          grandChild.iconKey ||
            selectedChild.iconKey ||
            selectedSubcategory.iconKey ||
            selectedCategory.iconKey,
          grandChild.name,
        ),
        href: explorerHref(topicsRoot, {
          categoryId: selectedCategory.id,
          subcategoryId: selectedSubcategory.id,
          childCategoryId: selectedChild.id,
          grandChildCategoryId: grandChild.id,
        }),
      }));
    }
    return [];
  }, [
    roots,
    categoryId,
    subcategoryId,
    childCategoryId,
    grandChildCategoryId,
    selectedCategory,
    selectedSubcategory,
    selectedChild,
    topicsRoot,
  ]);

  const crumbs = useMemo(() => {
    const items: Array<{ label: string; href: string }> = [
      { label: 'All Topics', href: topicsRoot },
    ];
    if (selectedCategory) {
      items.push({
        label: selectedCategory.name,
        href: explorerHref(topicsRoot, { categoryId: selectedCategory.id }),
      });
    }
    if (selectedCategory && selectedSubcategory) {
      items.push({
        label: selectedSubcategory.name,
        href: explorerHref(topicsRoot, {
          categoryId: selectedCategory.id,
          subcategoryId: selectedSubcategory.id,
        }),
      });
    }
    if (selectedCategory && selectedSubcategory && selectedChild) {
      items.push({
        label: selectedChild.name,
        href: explorerHref(topicsRoot, {
          categoryId: selectedCategory.id,
          subcategoryId: selectedSubcategory.id,
          childCategoryId: selectedChild.id,
        }),
      });
    }
    if (selectedCategory && selectedSubcategory && selectedChild && selectedGrandChild) {
      items.push({
        label: selectedGrandChild.name,
        href: explorerHref(topicsRoot, {
          categoryId: selectedCategory.id,
          subcategoryId: selectedSubcategory.id,
          childCategoryId: selectedChild.id,
          grandChildCategoryId: selectedGrandChild.id,
        }),
      });
    }
    return items;
  }, [selectedCategory, selectedSubcategory, selectedChild, selectedGrandChild, topicsRoot]);

  const parentHref =
    crumbs.length > 1 ? crumbs[crumbs.length - 2]!.href : topicsRoot;

  // Leaf = Grandchild Category, or a Sub / Child Category with no nested children.
  const leafFolderId = useMemo(() => {
    if (selectedGrandChild) return selectedGrandChild.id;
    if (selectedChild) {
      return childCount(selectedChild) === 0 ? selectedChild.id : null;
    }
    if (selectedSubcategory && childCount(selectedSubcategory) === 0) {
      return selectedSubcategory.id;
    }
    return null;
  }, [selectedGrandChild, selectedChild, selectedSubcategory]);

  useEffect(() => {
    if (tree.isLoading || tree.isError) return;
    if (categoryId && !selectedCategory) {
      router.replace(topicsRoot);
      return;
    }
    if (subcategoryId && selectedCategory && !selectedSubcategory) {
      router.replace(explorerHref(topicsRoot, { categoryId: selectedCategory.id }));
      return;
    }
    if (childCategoryId && selectedCategory && selectedSubcategory && !selectedChild) {
      router.replace(
        explorerHref(topicsRoot, {
          categoryId: selectedCategory.id,
          subcategoryId: selectedSubcategory.id,
        }),
      );
      return;
    }
    if (
      grandChildCategoryId &&
      selectedCategory &&
      selectedSubcategory &&
      selectedChild &&
      !selectedGrandChild
    ) {
      router.replace(
        explorerHref(topicsRoot, {
          categoryId: selectedCategory.id,
          subcategoryId: selectedSubcategory.id,
          childCategoryId: selectedChild.id,
        }),
      );
    }
  }, [
    tree.isLoading,
    tree.isError,
    categoryId,
    subcategoryId,
    childCategoryId,
    grandChildCategoryId,
    selectedCategory,
    selectedSubcategory,
    selectedChild,
    selectedGrandChild,
    router,
    topicsRoot,
  ]);

  const body = (
    <div className={cn(embedded ? 'space-y-5' : 'space-y-8')}>
      <nav aria-label="Topic folder path" className="space-y-3">
        <ol className="flex flex-wrap items-center gap-1.5 text-sm text-[var(--muted-strong)]">
          {crumbs.map((crumb, index) => {
            const isLast = index === crumbs.length - 1;
            return (
              <li key={crumb.href} className="flex items-center gap-1.5">
                {index > 0 ? (
                  <ChevronRight className="h-3.5 w-3.5 opacity-60" aria-hidden />
                ) : null}
                {isLast ? (
                  <span className="font-medium text-[var(--ink)]" aria-current="page">
                    {crumb.label}
                  </span>
                ) : (
                  <Link
                    href={crumb.href}
                    className="font-medium transition-colors hover:text-[var(--highlight)]"
                  >
                    {crumb.label}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
        {crumbs.length > 1 ? (
          <Link
            href={parentHref}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--muted-strong)] transition-colors hover:text-[var(--highlight)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Up
          </Link>
        ) : null}
      </nav>

      {tree.isLoading ? (
        <SkeletonRegion
          loading
          label="Loading topic folders"
          fallback={<DirectoryTileGridSkeleton count={8} />}
        >
          <span className="sr-only">Loading</span>
        </SkeletonRegion>
      ) : tree.isError ? (
        <EmptyState align="center" title="Couldn’t load topics" />
      ) : roots.length === 0 ? (
        <EmptyState align="center" title="No topics yet" />
      ) : (
        <div className="space-y-8">
          {folderTiles.length > 0 ? (
            <ul className="motion-stagger grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-5 lg:gap-4 xl:grid-cols-6">
              {folderTiles.map((tile) => (
                <li key={tile.id}>
                  <HomepageTileCard
                    href={tile.href}
                    title={tile.name}
                    iconKey={tile.iconKey}
                  />
                </li>
              ))}
            </ul>
          ) : null}

          {leafFolderId ? (
            <TopicSetList folderId={leafFolderId} setBasePath={setRoot} />
          ) : null}
        </div>
      )}
    </div>
  );

  if (embedded) {
    return (
      <div className="min-w-0 space-y-4">
        {activeFolderName ? (
          <h2 className="font-display text-base font-semibold tracking-tight text-[var(--ink)] sm:text-lg">
            {activeFolderName}
          </h2>
        ) : null}
        {body}
      </div>
    );
  }

  return (
    <DirectoryPageShell
      heading={activeFolderName ?? heading}
      breadcrumbLabel={breadcrumbLabel}
      backLabel="Back to homepage"
    >
      {body}
    </DirectoryPageShell>
  );
}
