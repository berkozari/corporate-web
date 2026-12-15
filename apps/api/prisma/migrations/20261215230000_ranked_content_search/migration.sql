BEGIN;
-- Preserve the six existing expression indexes and unranked discovery function.
CREATE FUNCTION corp_ranked_search_candidates(lang text, term text, kind_filter text, category_filter uuid, tag_filter uuid)
RETURNS TABLE(kind text, id uuid, slug text, revision_id uuid, score double precision)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  WITH candidates AS (
    SELECT 'PAGE'::text AS kind, p.id, p.slug::text AS slug, NULL::uuid AS revision_id, ts_rank_cd(corp_page_search_vector('pg_catalog.english'::regconfig, p.title, p.body), plainto_tsquery('pg_catalog.english'::regconfig, term), 32)::double precision AS score
    FROM pages p
    WHERE (kind_filter IS NULL OR kind_filter = 'PAGE') AND category_filter IS NULL AND tag_filter IS NULL
      AND lang = 'en' AND char_length(term) BETWEEN 2 AND 160 AND numnode(plainto_tsquery('pg_catalog.english'::regconfig, term)) > 0 AND p.status = 'PUBLISHED' AND p.published_at IS NOT NULL
      AND corp_page_search_vector('pg_catalog.english'::regconfig, p.title, p.body) @@ plainto_tsquery('pg_catalog.english'::regconfig, term)
    UNION ALL
    SELECT 'PAGE'::text, p.id, p.slug::text, NULL::uuid, ts_rank_cd(corp_block_search_vector('pg_catalog.english'::regconfig, b.data), plainto_tsquery('pg_catalog.english'::regconfig, term), 32)::double precision AS score
    FROM page_blocks b
    JOIN pages p ON p.id = b.page_id
    WHERE (kind_filter IS NULL OR kind_filter = 'PAGE') AND category_filter IS NULL AND tag_filter IS NULL
      AND lang = 'en' AND char_length(term) BETWEEN 2 AND 160 AND numnode(plainto_tsquery('pg_catalog.english'::regconfig, term)) > 0 AND p.status = 'PUBLISHED' AND p.published_at IS NOT NULL AND b.is_enabled AND b.schema_version = 1
      AND corp_block_search_vector('pg_catalog.english'::regconfig, b.data) @@ plainto_tsquery('pg_catalog.english'::regconfig, term)
    UNION ALL
    SELECT 'BLOG'::text, r.post_id, l.slug::text, r.id, ts_rank_cd(corp_blog_search_vector('pg_catalog.english'::regconfig, r.snapshot, 'en'), plainto_tsquery('pg_catalog.english'::regconfig, term), 32)::double precision AS score
    FROM blog_revisions r
    JOIN blog_published_locales l ON l.post_id = r.post_id AND l.revision_id = r.id AND l.locale = 'en'
    JOIN blog_published_locales sibling ON sibling.post_id = r.post_id AND sibling.revision_id = r.id AND sibling.locale = 'tr'
    WHERE (kind_filter IS NULL OR kind_filter = 'BLOG')
      AND (category_filter IS NULL OR r.snapshot -> 'categories' @> jsonb_build_array(jsonb_build_object('id', category_filter::text)))
      AND (tag_filter IS NULL OR r.snapshot -> 'tags' @> jsonb_build_array(jsonb_build_object('id', tag_filter::text)))
      AND lang = 'en' AND char_length(term) BETWEEN 2 AND 160 AND numnode(plainto_tsquery('pg_catalog.english'::regconfig, term)) > 0 AND r.state = 'PUBLISHED' AND r.retired_at IS NULL
      AND l.slug = r.snapshot -> 'en' ->> 'slug'
      AND sibling.slug = r.snapshot -> 'tr' ->> 'slug'
      AND l.published_at = r.published_at AND sibling.published_at = r.published_at
      AND corp_blog_search_vector('pg_catalog.english'::regconfig, r.snapshot, 'en') @@ plainto_tsquery('pg_catalog.english'::regconfig, term)
    UNION ALL
    SELECT 'PAGE'::text AS kind, p.id, t.slug::text AS slug, NULL::uuid AS revision_id, ts_rank_cd(corp_page_search_vector('pg_catalog.turkish'::regconfig, t.title, t.body), plainto_tsquery('pg_catalog.turkish'::regconfig, term), 32)::double precision AS score
    FROM pages p JOIN page_translations t ON t.page_id = p.id AND t.locale = 'tr'
    WHERE (kind_filter IS NULL OR kind_filter = 'PAGE') AND category_filter IS NULL AND tag_filter IS NULL
      AND lang = 'tr' AND char_length(term) BETWEEN 2 AND 160 AND numnode(plainto_tsquery('pg_catalog.turkish'::regconfig, term)) > 0 AND p.status = 'PUBLISHED' AND p.published_at IS NOT NULL
      AND corp_page_search_vector('pg_catalog.turkish'::regconfig, t.title, t.body) @@ plainto_tsquery('pg_catalog.turkish'::regconfig, term)
    UNION ALL
    SELECT 'PAGE'::text, p.id, t.slug::text, NULL::uuid, ts_rank_cd(corp_block_search_vector('pg_catalog.turkish'::regconfig, bt.data), plainto_tsquery('pg_catalog.turkish'::regconfig, term), 32)::double precision AS score
    FROM page_blocks b JOIN page_block_translations bt ON bt.block_id = b.id AND bt.locale = 'tr' AND bt.schema_version = 1
    JOIN pages p ON p.id = b.page_id JOIN page_translations t ON t.page_id = p.id AND t.locale = 'tr'
    WHERE (kind_filter IS NULL OR kind_filter = 'PAGE') AND category_filter IS NULL AND tag_filter IS NULL
      AND lang = 'tr' AND char_length(term) BETWEEN 2 AND 160 AND numnode(plainto_tsquery('pg_catalog.turkish'::regconfig, term)) > 0 AND p.status = 'PUBLISHED' AND p.published_at IS NOT NULL AND b.is_enabled AND b.schema_version = 1
      AND corp_block_search_vector('pg_catalog.turkish'::regconfig, bt.data) @@ plainto_tsquery('pg_catalog.turkish'::regconfig, term)
    UNION ALL
    SELECT 'BLOG'::text, r.post_id, l.slug::text, r.id, ts_rank_cd(corp_blog_search_vector('pg_catalog.turkish'::regconfig, r.snapshot, 'tr'), plainto_tsquery('pg_catalog.turkish'::regconfig, term), 32)::double precision AS score
    FROM blog_revisions r
    JOIN blog_published_locales l ON l.post_id = r.post_id AND l.revision_id = r.id AND l.locale = 'tr'
    JOIN blog_published_locales sibling ON sibling.post_id = r.post_id AND sibling.revision_id = r.id AND sibling.locale = 'en'
    WHERE (kind_filter IS NULL OR kind_filter = 'BLOG')
      AND (category_filter IS NULL OR r.snapshot -> 'categories' @> jsonb_build_array(jsonb_build_object('id', category_filter::text)))
      AND (tag_filter IS NULL OR r.snapshot -> 'tags' @> jsonb_build_array(jsonb_build_object('id', tag_filter::text)))
      AND lang = 'tr' AND char_length(term) BETWEEN 2 AND 160 AND numnode(plainto_tsquery('pg_catalog.turkish'::regconfig, term)) > 0 AND r.state = 'PUBLISHED' AND r.retired_at IS NULL
      AND l.slug = r.snapshot -> 'tr' ->> 'slug'
      AND sibling.slug = r.snapshot -> 'en' ->> 'slug'
      AND l.published_at = r.published_at AND sibling.published_at = r.published_at
      AND corp_blog_search_vector('pg_catalog.turkish'::regconfig, r.snapshot, 'tr') @@ plainto_tsquery('pg_catalog.turkish'::regconfig, term)
  )
  SELECT c.kind, c.id, c.slug, c.revision_id, max(c.score) AS score
  FROM candidates c GROUP BY c.kind, c.id, c.slug, c.revision_id
  ORDER BY max(c.score) DESC, c.kind ASC, c.id ASC
  LIMIT 1001;
$$;
COMMIT;
