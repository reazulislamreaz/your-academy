import { BadRequestException } from '@nestjs/common';
import { CategoryScope } from '@prisma/client';
import { TopicImportService } from '../topic-import.service';

jest.mock('../excel-parser', () => ({
  ...jest.requireActual('../excel-parser'),
  parseTopicWorkbook: jest.fn(async () => ({
    rows: [
      {
        rowNumber: 2,
        sourceSerial: '1',
        questionText: 'প্রশ্ন',
        examLabel: null,
        optionA: 'ক',
        optionB: 'খ',
        optionC: 'গ',
        optionD: 'ঘ',
        correctKey: 'a',
        correctAnswer: 'ক',
      },
    ],
  })),
}));

type CategoryRow = {
  id: string;
  parentId: string | null;
  scope: CategoryScope;
  isActive: boolean;
  name: string;
};

/** Topic tree: root → sub → child → grand, plus a sibling L3/L4 and a Preli node. */
const TREE: CategoryRow[] = [
  { id: 'root', parentId: null, scope: CategoryScope.TOPIC, isActive: true, name: 'Bangla' },
  { id: 'sub', parentId: 'root', scope: CategoryScope.TOPIC, isActive: true, name: 'Literature' },
  { id: 'child', parentId: 'sub', scope: CategoryScope.TOPIC, isActive: true, name: 'Charyapada' },
  { id: 'grand', parentId: 'child', scope: CategoryScope.TOPIC, isActive: true, name: 'Poets' },
  { id: 'child2', parentId: 'sub', scope: CategoryScope.TOPIC, isActive: true, name: 'Other' },
  { id: 'grand2', parentId: 'child2', scope: CategoryScope.TOPIC, isActive: true, name: 'Other L4' },
  {
    id: 'grandOff',
    parentId: 'child',
    scope: CategoryScope.TOPIC,
    isActive: false,
    name: 'Inactive L4',
  },
  {
    id: 'preliL3',
    parentId: 'child',
    scope: CategoryScope.PRELIMINARY,
    isActive: true,
    name: 'Wrong scope',
  },
];

describe('TopicImportService — Level-4 grandchild category', () => {
  const created: { data?: Record<string, unknown> } = {};
  const updates: { batch?: Record<string, unknown>; questions?: Record<string, unknown> } = {};

  const batchRow = (over: Record<string, unknown> = {}) => ({
    id: 'batch-1',
    batchCode: 'TB-1',
    displayName: 'Set',
    originalFilename: 'set.xlsx',
    fileSha256: 'x',
    status: 'COMPLETED',
    totalRows: 1,
    importedCount: 1,
    createdAt: new Date(),
    importedAt: new Date(),
    categoryId: 'root',
    subcategoryId: 'sub',
    childCategoryId: 'child',
    grandChildCategoryId: 'grand',
    category: { id: 'root', name: 'Bangla' },
    subcategory: { id: 'sub', name: 'Literature', iconKey: null },
    childCategory: { id: 'child', name: 'Charyapada', iconKey: null },
    grandChildCategory: { id: 'grand', name: 'Poets', iconKey: null },
    uploadedBy: { id: 'u1', name: 'Admin' },
    _count: { questions: 1 },
    ...over,
  });

  const tx = {
    topicUploadBatch: {
      create: jest.fn(async (args: { data: Record<string, unknown> }) => {
        created.data = args.data;
        return { id: 'batch-1' };
      }),
      update: jest.fn(async (args: { data: Record<string, unknown> }) => {
        updates.batch = args.data;
        return {};
      }),
    },
    topicQuestion: {
      updateMany: jest.fn(async (args: { data: Record<string, unknown> }) => {
        updates.questions = args.data;
        return { count: 1 };
      }),
    },
  };

  const prisma = {
    category: {
      findFirst: jest.fn(
        async ({
          where,
        }: {
          where: { id: string; scope: CategoryScope; parentId: string | null; isActive: boolean };
        }) =>
          TREE.find(
            (c) =>
              c.id === where.id &&
              c.scope === where.scope &&
              c.parentId === where.parentId &&
              c.isActive === where.isActive,
          ) ?? null,
      ),
    },
    topicUploadBatch: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(async () => batchRow()),
    },
    $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
  };

  const file = {
    buffer: Buffer.from('xlsx'),
    originalname: 'set.xlsx',
  } as Express.Multer.File;

  let service: TopicImportService;

  beforeEach(() => {
    jest.clearAllMocks();
    delete created.data;
    delete updates.batch;
    delete updates.questions;
    service = new TopicImportService(prisma as never);
  });

  const upload = (over: Record<string, string | null | undefined>) =>
    service.upload({
      file,
      categoryId: 'root',
      subcategoryId: 'sub',
      childCategoryId: 'child',
      uploadedById: 'u1',
      ...over,
    });

  it('persists grandChildCategoryId on the batch and every question', async () => {
    const result = await upload({ grandChildCategoryId: 'grand' });

    expect(created.data).toMatchObject({
      categoryId: 'root',
      subcategoryId: 'sub',
      childCategoryId: 'child',
      grandChildCategoryId: 'grand',
    });
    const questions = (created.data?.questions as { create: Record<string, unknown>[] }).create;
    expect(questions).toHaveLength(1);
    expect(questions[0]).toMatchObject({
      childCategoryId: 'child',
      grandChildCategoryId: 'grand',
    });
    expect(result.grandChildCategory).toEqual({ id: 'grand', name: 'Poets', iconKey: null });
  });

  it('keeps L3-only uploads working (grandchild stays null)', async () => {
    await upload({});
    expect(created.data).toMatchObject({ childCategoryId: 'child', grandChildCategoryId: null });
  });

  it.each([
    ['without a Child Category', { childCategoryId: null, grandChildCategoryId: 'grand' }],
    ['under a different Child Category', { grandChildCategoryId: 'grand2' }],
    ['that is inactive', { grandChildCategoryId: 'grandOff' }],
    ['from another bank scope', { grandChildCategoryId: 'preliL3' }],
    ['that is actually the Child Category itself', { grandChildCategoryId: 'child' }],
  ])('rejects a Grandchild Category %s', async (_label, over) => {
    const err = await upload(over).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(JSON.stringify((err as BadRequestException).getResponse())).toContain(
      'INVALID_GRANDCHILD_CATEGORY',
    );
    expect(tx.topicUploadBatch.create).not.toHaveBeenCalled();
  });

  it('rejects a broken upper chain even when the L4 is valid', async () => {
    const err = await upload({ childCategoryId: 'child', subcategoryId: 'root' }).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(BadRequestException);
    expect(JSON.stringify((err as BadRequestException).getResponse())).toContain(
      'INVALID_SUBCATEGORY',
    );
  });

  it('updateBatch moves batch + questions to a new L4', async () => {
    prisma.topicUploadBatch.findUnique
      .mockResolvedValueOnce(batchRow({ grandChildCategoryId: null }))
      .mockResolvedValueOnce(batchRow());

    await service.updateBatch('batch-1', { grandChildCategoryId: 'grand' });

    expect(updates.batch).toMatchObject({ childCategoryId: 'child', grandChildCategoryId: 'grand' });
    expect(updates.questions).toMatchObject({
      childCategoryId: 'child',
      grandChildCategoryId: 'grand',
    });
  });

  it('updateBatch clears the old L4 when the L3 changes without a new L4', async () => {
    prisma.topicUploadBatch.findUnique
      .mockResolvedValueOnce(batchRow())
      .mockResolvedValueOnce(batchRow());

    await service.updateBatch('batch-1', { childCategoryId: 'child2' });

    expect(updates.batch).toMatchObject({ childCategoryId: 'child2', grandChildCategoryId: null });
    expect(updates.questions).toMatchObject({
      childCategoryId: 'child2',
      grandChildCategoryId: null,
    });
  });
});
