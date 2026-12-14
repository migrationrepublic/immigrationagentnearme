-- ============================================================================
-- SEO Admin: up to 10 focus keywords + schema image control (2026-12-05)
--
-- The live site (Rank Math PRO) has posts with 6–7 focus keywords; the CMS
-- capped them at 5, so the imported schema "keywords" lost the last ones.
-- 1 primary + up to 9 additional. Idempotent; changes no data.
-- ============================================================================

alter table public.seo_post_seo drop constraint if exists seo_post_seo_additional_keywords_check;
alter table public.seo_post_seo add constraint seo_post_seo_additional_keywords_check
  check (jsonb_typeof(additional_keywords) = 'array' and jsonb_array_length(additional_keywords) <= 9);

-- ── Schema image control (same release, 2026-12-05) ─────────────────────────
-- Rank Math uses the featured image, else the first content image, as the
-- page's schema ImageObject — except on some Elementor pages where it adds
-- none. 'auto' = that rule (default); 'none' = no schema image (set by the
-- WordPress importer where the live page had none, so the output matches).
alter table public.seo_post_schema add column if not exists schema_image text not null default 'auto';
alter table public.seo_post_schema drop constraint if exists seo_post_schema_schema_image_check;
alter table public.seo_post_schema add constraint seo_post_schema_schema_image_check check (schema_image in ('auto', 'none'));
