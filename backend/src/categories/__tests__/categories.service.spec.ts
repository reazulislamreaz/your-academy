import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { CategoryScope } from '@prisma/client';
import { CategoriesService } from '../categories.service';

describe('CategoriesService', () => {
  const prisma = {
    category: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
      aggregate: jest.fn(),
    },
    question: { count: jest.fn() },
    writtenQuestion: { count: jest.fn() },
    document: { count: jest.fn() },
    practiceSet: { count: jest.fn() },
  };
  const audit = { record: jest.fn() };
  let service: CategoriesService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.category.aggregate.mockResolvedValue({ _max: { sortOrder: null } });
    service = new CategoriesService(prisma as never, audit as never);
  });

  it('rejects duplicate root category names within the same scope', async () => {
    prisma.category.findMany.mockResolvedValue([{ id: '1', name: 'বাংলা' }]);
    await expect(
      service.create({ name: 'বাংলা', scope: CategoryScope.PRELIMINARY }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('allows the same name in Written vs Preliminary scopes', async () => {
    prisma.category.findMany.mockResolvedValue([]);
    prisma.category.findUnique.mockResolvedValue(null);
    prisma.category.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'new',
      ...data,
    }));

    const created = await service.create({ name: 'বাংলা', scope: CategoryScope.WRITTEN });
    expect(created).toMatchObject({
      name: 'বাংলা',
      scope: CategoryScope.WRITTEN,
      parentId: null,
    });
  });

  it('rejects subcategory under another subcategory for Preliminary', async () => {
    prisma.category.findUnique
      .mockResolvedValueOnce({
        id: 'child',
        parentId: 'root',
        name: 'Topic',
        scope: CategoryScope.PRELIMINARY,
      })
      .mockResolvedValueOnce({ parentId: 'root' });
    await expect(service.create({ name: 'Deep', parentId: 'child' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('allows Topic Base child category under a subcategory (depth 3)', async () => {
    prisma.category.findUnique
      .mockResolvedValueOnce({
        id: 'sub',
        parentId: 'root',
        name: 'Grammar',
        scope: CategoryScope.TOPIC,
      })
      .mockResolvedValueOnce({ parentId: 'root' })
      .mockResolvedValueOnce({ parentId: null });
    prisma.category.findMany.mockResolvedValue([]);
    prisma.category.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'child',
      ...data,
    }));

    const created = await service.create({ name: 'Charyapada', parentId: 'sub' });
    expect(created).toMatchObject({
      name: 'Charyapada',
      parentId: 'sub',
      scope: CategoryScope.TOPIC,
    });
  });

  it('allows Topic Base grandchild category under a child category (depth 4)', async () => {
    prisma.category.findUnique.mockReset();
    prisma.category.findUnique
      .mockResolvedValueOnce({
        id: 'child',
        parentId: 'sub',
        name: 'Charyapada',
        scope: CategoryScope.TOPIC,
      })
      .mockResolvedValueOnce({ parentId: 'sub' })
      .mockResolvedValueOnce({ parentId: 'root' })
      .mockResolvedValueOnce({ parentId: null })
      .mockResolvedValue(null);
    prisma.category.findMany.mockResolvedValue([]);
    prisma.category.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'grandchild',
      ...data,
    }));

    const created = await service.create({ name: 'Poets', parentId: 'child' });
    expect(created).toMatchObject({
      name: 'Poets',
      parentId: 'child',
      scope: CategoryScope.TOPIC,
    });
  });

  it('rejects a fifth Topic Base level under a grandchild category', async () => {
    prisma.category.findUnique.mockReset();
    prisma.category.findUnique
      .mockResolvedValueOnce({
        id: 'grandchild',
        parentId: 'child',
        name: 'Poets',
        scope: CategoryScope.TOPIC,
      })
      .mockResolvedValueOnce({ parentId: 'child' })
      .mockResolvedValueOnce({ parentId: 'sub' })
      .mockResolvedValueOnce({ parentId: 'root' })
      .mockResolvedValueOnce({ parentId: null });
    prisma.category.findMany.mockResolvedValue([]);

    const err = await service
      .create({ name: 'Too deep', parentId: 'grandchild' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(JSON.stringify((err as BadRequestException).getResponse())).toContain(
      'Topic Base allows at most four levels',
    );
    expect(prisma.category.create).not.toHaveBeenCalled();
  });

  it('still caps Preliminary at two levels while Topic allows four', async () => {
    prisma.category.findUnique.mockReset();
    prisma.category.findUnique
      .mockResolvedValueOnce({
        id: 'sub',
        parentId: 'root',
        name: 'Grammar',
        scope: CategoryScope.PRELIMINARY,
      })
      .mockResolvedValueOnce({ parentId: 'root' })
      .mockResolvedValueOnce({ parentId: null });
    prisma.category.findMany.mockResolvedValue([]);

    const err = await service.create({ name: 'Deep', parentId: 'sub' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(JSON.stringify((err as BadRequestException).getResponse())).toContain(
      'Only two category levels are allowed',
    );
  });

  it('rejects moving a Topic sub category with grandchildren under another sub category', async () => {
    prisma.category.findUnique.mockReset();
    prisma.category.findMany.mockReset();
    prisma.category.findUnique
      // existing node: L2 "subA" (has L3 + L4 below it)
      .mockResolvedValueOnce({
        id: 'subA',
        parentId: 'root',
        name: 'Sub A',
        scope: CategoryScope.TOPIC,
      })
      // new parent: L2 "subB"
      .mockResolvedValueOnce({
        id: 'subB',
        parentId: 'root',
        name: 'Sub B',
        scope: CategoryScope.TOPIC,
      })
      // depthOf(subB): subB → root → null
      .mockResolvedValueOnce({ parentId: 'root' })
      .mockResolvedValueOnce({ parentId: null });
    // levelsBelow(subA): one L3, one L4, then nothing
    prisma.category.findMany
      .mockResolvedValueOnce([{ id: 'childA' }])
      .mockResolvedValueOnce([{ id: 'grandA' }])
      .mockResolvedValueOnce([]);

    // subB is depth 2 → subA becomes 3, its L3 → 4, its L4 → 5 (over the cap).
    await expect(service.update('subA', { parentId: 'subB' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.category.update).not.toHaveBeenCalled();
  });

  it('rejects scope mismatch and inherits parent Written scope', async () => {
    prisma.category.findUnique.mockResolvedValue({
      id: 'root',
      parentId: null,
      name: 'Written Root',
      scope: CategoryScope.WRITTEN,
    });
    prisma.category.findMany.mockResolvedValue([]);
    prisma.category.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'child',
      ...data,
    }));

    await expect(
      service.create({
        name: 'Essay',
        parentId: 'root',
        scope: CategoryScope.PRELIMINARY,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await service.create({ name: 'Essay', parentId: 'root' });
    expect(prisma.category.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ scope: CategoryScope.WRITTEN, parentId: 'root' }),
      }),
    );
  });

  it('creates a root category with generated slug', async () => {
    prisma.category.findMany.mockResolvedValue([]);
    prisma.category.findUnique.mockResolvedValue(null);
    prisma.category.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'new',
      ...data,
    }));

    const created = await service.create({ name: 'Mathematics' });
    expect(created).toMatchObject({
      name: 'Mathematics',
      isActive: true,
      parentId: null,
      scope: CategoryScope.PRELIMINARY,
    });
    expect(prisma.category.create).toHaveBeenCalled();
  });

  it('blocks hard delete when questions exist', async () => {
    prisma.category.findUnique.mockResolvedValue({
      id: 'cat',
      name: 'Bangla',
      parentId: null,
      scope: CategoryScope.PRELIMINARY,
    });
    prisma.category.count.mockResolvedValue(0);
    prisma.question.count.mockResolvedValueOnce(3).mockResolvedValueOnce(0);
    prisma.writtenQuestion.count.mockResolvedValue(0);
    prisma.document.count.mockResolvedValue(0);
    prisma.practiceSet.count.mockResolvedValue(0);

    await expect(service.remove('cat', 'admin', true)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.category.delete).not.toHaveBeenCalled();
  });

  it('hard deletes unused categories', async () => {
    prisma.category.findUnique.mockResolvedValue({
      id: 'cat',
      name: 'Orphan',
      parentId: null,
      scope: CategoryScope.WRITTEN,
    });
    prisma.category.count.mockResolvedValue(0);
    prisma.question.count.mockResolvedValue(0);
    prisma.writtenQuestion.count.mockResolvedValue(0);
    prisma.document.count.mockResolvedValue(0);
    prisma.practiceSet.count.mockResolvedValue(0);
    prisma.category.delete.mockResolvedValue({});

    await expect(service.remove('cat', 'admin', true)).resolves.toEqual({ id: 'cat', deleted: true });
    expect(prisma.category.delete).toHaveBeenCalled();
  });

  it('returns not found for missing parent', async () => {
    prisma.category.findUnique.mockResolvedValue(null);
    await expect(
      service.create({ name: 'Child', parentId: 'missing' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
