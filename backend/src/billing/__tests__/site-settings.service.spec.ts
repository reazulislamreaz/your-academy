import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateAccessSettingsDto } from '../dto/billing.dto';
import { SiteSettingsService } from '../site-settings.service';

describe('SiteSettingsService — Meta Pixel ID', () => {
  const baseRow = {
    id: 'default',
    paidSystemEnabled: false,
    preliFreeSetCount: 10,
    writtenFreeSetCount: 10,
    metaPixelId: null as string | null,
    updatedById: null,
    updatedAt: new Date('2026-11-30T00:00:00Z'),
  };

  function setup() {
    let row = { ...baseRow };
    const prisma = {
      siteSetting: {
        upsert: jest.fn(
          async ({ update }: { update: Partial<typeof baseRow> }) => (row = { ...row, ...update }),
        ),
      },
    };
    return { service: new SiteSettingsService(prisma as never), prisma };
  }

  const errs = async (body: object) =>
    (await validate(plainToInstance(UpdateAccessSettingsDto, body))).map((e) => e.property);

  it('DTO accepts a 10–20 digit ID, an empty string (disable) and null', async () => {
    expect(await errs({ metaPixelId: '1309234254262917' })).toEqual([]);
    expect(await errs({ metaPixelId: '1234567890' })).toEqual([]);
    expect(await errs({ metaPixelId: '1'.repeat(20) })).toEqual([]);
    expect(await errs({ metaPixelId: '' })).toEqual([]);
    expect(await errs({ metaPixelId: null })).toEqual([]);
    expect(await errs({})).toEqual([]);
  });

  it('DTO rejects non-digits, wrong lengths, whitespace and non-strings', async () => {
    for (const bad of [
      '123456789', // 9 digits
      '1'.repeat(21),
      '13092342542629a7',
      ' 1309234254262917',
      '1309-2342-5426',
      '<script>',
      1309234254262917,
    ]) {
      expect(await errs({ metaPixelId: bad })).toEqual(['metaPixelId']);
    }
  });

  it('stores a valid ID and exposes it in the admin DTO', async () => {
    const { service, prisma } = setup();
    const s = await service.update({ metaPixelId: '1309234254262917' }, 'admin-1');
    expect(prisma.siteSetting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { metaPixelId: '1309234254262917', updatedById: 'admin-1' },
      }),
    );
    expect(service.toDto(s).metaPixelId).toBe('1309234254262917');
  });

  it('empty string disables tracking: stored as null', async () => {
    const { service, prisma } = setup();
    await service.update({ metaPixelId: '1309234254262917' }, 'admin-1');
    const s = await service.update({ metaPixelId: '' }, 'admin-1');
    expect(prisma.siteSetting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { metaPixelId: null, updatedById: 'admin-1' } }),
    );
    expect(s.metaPixelId).toBeNull();
  });

  it('leaves the Pixel ID alone when a patch does not mention it', async () => {
    const { service, prisma } = setup();
    await service.update({ paidSystemEnabled: true }, 'admin-1');
    expect(prisma.siteSetting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { paidSystemEnabled: true, updatedById: 'admin-1' } }),
    );
  });
});
