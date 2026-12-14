-- ============================================================================
-- SEO Admin: Rank Math snapshot per post (2026-12-06)
--
-- Imported WordPress posts keep exactly what Rank Math printed at the switch:
--   score            rank_math_seo_score as saved in WordPress (0–100)
--   autoDescription  the automatic meta description WordPress printed
--   contentHash / primaryKeyword / seoHash  what those values belong to
-- The CMS uses them while the post is unchanged and computes its own after an
-- edit (see src/modules/cms/core/rank-math.ts). Additive and idempotent; no
-- existing data is changed.
-- ============================================================================

alter table public.seo_post_seo add column if not exists rank_math jsonb;
alter table public.seo_post_seo drop constraint if exists seo_post_seo_rank_math_check;
alter table public.seo_post_seo add constraint seo_post_seo_rank_math_check check (
  rank_math is null or (
    jsonb_typeof(rank_math) = 'object'
    and (rank_math->'score' is null or jsonb_typeof(rank_math->'score') = 'null'
         or (jsonb_typeof(rank_math->'score') = 'number' and (rank_math->>'score')::numeric between 0 and 100))
  )
);
