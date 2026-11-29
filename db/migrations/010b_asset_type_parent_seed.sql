-- ---------------------------------------------------------------------------
-- Taze kurulumda 011_bonsai_type.sql için üst türleri hazırlar.
--
-- 011, 'canli-bitki-bonsai' kaydını 'canli-bitki' üst türüne bağlar. Bu türler
-- normalde db/seed.sql ile yüklenir; ancak migration'lar seed'den önce çalıştığı
-- için taze veritabanında yabancı anahtar hatası oluşuyordu. Burada yalnızca
-- kimlik ve üst ilişki asgari olarak eklenir; seed daha sonra aynı kayıtları
-- tam şablonla günceller (ON CONFLICT DO UPDATE).
--
-- Mevcut veritabanlarında kayıtlar zaten olduğu için bu migration etkisizdir.
-- ---------------------------------------------------------------------------

BEGIN;

INSERT INTO asset_types (id, parent_id, label, icon, sort_order, attributes_schema)
VALUES
  ('canli', NULL, 'Canlılar', 'leaf', 10, '{}'),
  ('canli-bitki', 'canli', 'Bitkiler ve ağaçlar', 'sprout', 11, '{}')
ON CONFLICT (id) DO NOTHING;

COMMIT;
