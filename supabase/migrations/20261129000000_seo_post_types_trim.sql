-- ============================================================================
-- SEO Admin: content types managed in the CMS (2026-11-29)
--
-- Home, About, Contact, Tools and the city pages are hard-coded Next.js pages,
-- so the CMS no longer offers the "Pages" and "City Pages" content types.
--
-- Safe by design (no content is ever deleted):
--   * a type is removed only when NO post uses it;
--   * idempotent: running it again changes nothing;
--   * needs 20261128000000_seo_cms.sql first. If the CMS tables are not in this
--     database (wrong project, or that migration not applied yet) it changes
--     nothing and says so, instead of failing.
-- ============================================================================

do $$
begin
  if to_regclass('public.seo_post_types') is null or to_regclass('public.seo_posts') is null then
    raise notice 'SEO CMS tables not found in this database. Apply 20261128000000_seo_cms.sql first (and check you are in the right Supabase project). Nothing was changed.';
    return;
  end if;

  delete from public.seo_post_types t
  where t.id in ('page', 'city_page')
    and not exists (select 1 from public.seo_posts p where p.post_type = t.id);
end
$$;
