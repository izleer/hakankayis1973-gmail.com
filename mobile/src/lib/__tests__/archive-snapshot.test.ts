import { describe, expect, it } from 'vitest';
import {
  ARCHIVE_SNAPSHOT_FORMAT,
  ARCHIVE_SNAPSHOT_VERSION,
  archiveSnapshotFromRows,
} from '../archive-snapshot';

describe('archiveSnapshotFromRows', () => {
  it('SQLite satırlarını camelCase anlık görüntüye çevirir', () => {
    const snapshot = archiveSnapshotFromRows({
      generatedAt: '2026-11-30T10:00:00.000Z',
      types: [
        { slug: 'canli', name: 'Canlılar', parent_slug: null, sort: 10 },
        { slug: 'canli-bitki', name: 'Bitkiler', parent_slug: 'canli', sort: 11 },
      ],
      assets: [
        {
          id: 'a1',
          name: 'Luna',
          type_slug: 'canli-bitki',
          description: 'Kedi',
          location: 'Salon',
          acquired_on: '2024-05-01',
          cover_path: 'a1/cover.jpg',
          visibility: 'private',
          status: 'active',
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-02T00:00:00.000Z',
          deleted_at: null,
        },
      ],
      entries: [
        {
          id: 'e1',
          asset_id: 'a1',
          type: 'measurement',
          title: 'Boy',
          note: null,
          occurred_at: '2026-02-01T00:00:00.000Z',
          measurement_value: 42.5,
          measurement_unit: 'cm',
          reminder_at: null,
          reminder_done: 1,
          extra_json: '{"foo":"bar"}',
          created_at: '2026-02-01T00:00:00.000Z',
          updated_at: '2026-02-01T00:00:00.000Z',
          deleted_at: null,
        },
      ],
      media: [
        {
          id: 'm1',
          asset_id: 'a1',
          entry_id: 'e1',
          kind: 'image',
          relative_path: 'a1/photo.jpg',
          mime: 'image/jpeg',
          bytes: 1234,
          width: 800,
          height: 600,
          created_at: '2026-02-01T00:00:00.000Z',
          deleted_at: null,
        },
      ],
    });

    expect(snapshot.format).toBe(ARCHIVE_SNAPSHOT_FORMAT);
    expect(snapshot.formatVersion).toBe(ARCHIVE_SNAPSHOT_VERSION);
    expect(snapshot.counts).toEqual({ types: 2, assets: 1, entries: 1, media: 1 });
    expect(snapshot.assetTypes[1]).toEqual({
      slug: 'canli-bitki',
      name: 'Bitkiler',
      parentSlug: 'canli',
      sort: 11,
    });
    expect(snapshot.assets[0]?.typeSlug).toBe('canli-bitki');
    expect(snapshot.entries[0]?.measurementValue).toBe(42.5);
    expect(snapshot.entries[0]?.reminderDone).toBe(true);
    expect(snapshot.entries[0]?.extra).toEqual({ foo: 'bar' });
    expect(snapshot.media[0]?.relativePath).toBe('a1/photo.jpg');
  });

  it('bozuk extra_json değerini null yapar ve silinmiş kayıtları korur', () => {
    const snapshot = archiveSnapshotFromRows({
      generatedAt: '2026-11-30T10:00:00.000Z',
      types: [],
      assets: [],
      entries: [
        {
          id: 'e2',
          asset_id: 'a1',
          type: 'note',
          title: 'Not',
          note: 'içerik',
          occurred_at: '2026-02-01T00:00:00.000Z',
          measurement_value: null,
          measurement_unit: null,
          reminder_at: null,
          reminder_done: 0,
          extra_json: '{bozuk',
          created_at: '2026-02-01T00:00:00.000Z',
          updated_at: '2026-02-01T00:00:00.000Z',
          deleted_at: '2026-03-01T00:00:00.000Z',
        },
      ],
      media: [],
    });

    expect(snapshot.entries[0]?.extra).toBeNull();
    expect(snapshot.entries[0]?.deletedAt).toBe('2026-03-01T00:00:00.000Z');
    expect(snapshot.counts.entries).toBe(1);
  });
});
