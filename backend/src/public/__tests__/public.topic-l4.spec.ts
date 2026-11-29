import { CategoryScope } from '@prisma/client';
import { PublicService } from '../public.service';

describe('PublicService — Topic Base Level-4 (grandchild) folders', () => {
  const prisma = {
    category: { findFirst: jest.fn(), findMany: jest.fn() },
    topicUploadBatch: { count: jest.fn(), findMany: jest.fn() },
  };
  let service: PublicService;

  const counts = (over: Record<string, number> = {}) => ({
    topicQuestions: 0,
    topicSubQuestions: 0,
    topicChildQuestions: 0,
    topicGrandChildQuestions: 0,
    children: 0,
    ...over,
  });

  const grandNode = {
    id: 'grand',
    name: 'Poets',
    slug: 'poets',
    description: null,
    iconKey: null,
    parentId: 'child',
    parent: {
      id: 'child',
      name: 'Charyapada',
      slug: 'charyapada',
      iconKey: null,
      parentId: 'sub',
      parent: {
        id: 'sub',
        name: 'Literature',
        slug: 'literature',
        iconKey: null,
        parentId: 'root',
        parent: { id: 'root', name: 'Bangla', slug: 'bangla', iconKey: null },
      },
    },
    _count: counts({ topicGrandChildQuestions: 7 }),
  };

  const childNode = (childrenCount: number) => ({
    id: 'child',
    name: 'Charyapada',
    slug: 'charyapada',
    description: null,
    iconKey: null,
    parentId: 'sub',
    parent: {
      id: 'sub',
      name: 'Literature',
      slug: 'literature',
      iconKey: null,
      parentId: 'root',
      parent: { id: 'root', name: 'Bangla', slug: 'bangla', iconKey: null, parentId: null, parent: null },
    },
    _count: counts({ topicChildQuestions: 12, children: childrenCount }),
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.topicUploadBatch.count.mockResolvedValue(0);
    prisma.topicUploadBatch.findMany.mockResolvedValue([]);
    service = new PublicService(prisma as never, {} as never);
  });

  it('resolves a Level-4 node with its full L1 → L3 chain', async () => {
    prisma.category.findFirst.mockResolvedValue(grandNode);
    const meta = await service.getTopicSubcategory('grand');
    expect(meta).toMatchObject({
      id: 'grand',
      level: 'grandchild',
      questionCount: 7,
      folderCount: 0,
      category: { id: 'root' },
      subcategory: { id: 'sub' },
      childCategory: { id: 'child' },
      grandChildCategory: { id: 'grand' },
    });
  });

  it('lists sets for a Level-4 leaf by grandChildCategoryId', async () => {
    prisma.category.findFirst.mockResolvedValue(grandNode);
    await service.listTopicSets('grand');
    expect(prisma.topicUploadBatch.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ grandChildCategoryId: 'grand' }),
      }),
    );
  });

  it('treats a Level-3 node with grandchildren as an intermediate folder (no sets)', async () => {
    prisma.category.findFirst.mockResolvedValue(childNode(2));
    const meta = await service.getTopicSubcategory('child');
    expect(meta).toMatchObject({ level: 'child', folderCount: 2, grandChildCategory: null });

    const sets = await service.listTopicSets('child');
    expect(sets.items).toEqual([]);
    expect(prisma.topicUploadBatch.findMany).not.toHaveBeenCalled();
  });

  it('keeps L3-leaf sets visible (only batches without an L4)', async () => {
    prisma.category.findFirst.mockResolvedValue(childNode(0));
    await service.listTopicSets('child');
    expect(prisma.topicUploadBatch.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ childCategoryId: 'child', grandChildCategoryId: null }),
      }),
    );
  });

  it('nests Level-4 folders in the public directory tree', async () => {
    prisma.category.findMany.mockResolvedValue([
      {
        id: 'root',
        name: 'Bangla',
        slug: 'bangla',
        description: null,
        iconKey: null,
        sortOrder: 0,
        scope: CategoryScope.TOPIC,
        children: [
          {
            id: 'sub',
            name: 'Literature',
            slug: 'literature',
            description: null,
            iconKey: null,
            sortOrder: 0,
            _count: { topicSubQuestions: 3 },
            children: [
              {
                id: 'child',
                name: 'Charyapada',
                slug: 'charyapada',
                description: null,
                iconKey: null,
                sortOrder: 0,
                _count: { topicChildQuestions: 3 },
                children: [
                  {
                    id: 'grand',
                    name: 'Poets',
                    slug: 'poets',
                    description: null,
                    iconKey: null,
                    sortOrder: 0,
                    _count: { topicGrandChildQuestions: 2 },
                  },
                ],
              },
            ],
          },
        ],
      },
    ]);

    const tree = await service.listTopicDirectory();
    expect(tree[0]!.children[0]!.children[0]!.children).toEqual([
      expect.objectContaining({
        id: 'grand',
        questionCount: 2,
        parentId: 'child',
        parentName: 'Charyapada',
      }),
    ]);
  });
});
