BEGIN;
SET LOCAL lock_timeout = '10s';

-- Fixed dictionaries and deterministic inputs; no session default text search configuration.
CREATE FUNCTION corp_page_search_vector(config regconfig, title text, body text)
RETURNS tsvector LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog AS $$
  SELECT setweight(to_tsvector(config, coalesce(title, '')), 'A') ||
         setweight(to_tsvector(config, coalesce(body, '')), 'C');
$$;

-- Only displayable text fields; do not index href, mediaId, node/mark names or raw JSON keys.
CREATE FUNCTION corp_block_search_vector(config regconfig, data jsonb)
RETURNS tsvector LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog AS $$
  SELECT jsonb_to_tsvector(config,
      jsonb_path_query_array(data, '$.title') ||
      jsonb_path_query_array(data, '$.description') ||
      jsonb_path_query_array(data, '$.button.label') ||
      jsonb_path_query_array(data, '$.sections[*].text') ||
      jsonb_path_query_array(data, '$.items[*].title') ||
      jsonb_path_query_array(data, '$.items[*].description') ||
      jsonb_path_query_array(data, '$.items[*].question') ||
      jsonb_path_query_array(data, '$.items[*].answer') ||
      jsonb_path_query_array(data, '$.items[*].label') ||
      jsonb_path_query_array(data, '$.items[*].value') ||
      jsonb_path_query_array(data, '$.caption') ||
      jsonb_path_query_array(data, '$.altText') ||
      jsonb_path_query_array(data, '$.images[*].caption') ||
      jsonb_path_query_array(data, '$.images[*].altText'),
      '["string"]'::jsonb);
$$;

CREATE FUNCTION corp_blog_search_vector(config regconfig, snapshot jsonb, lang text)
RETURNS tsvector LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog AS $$
  SELECT setweight(to_tsvector(config, coalesce(snapshot -> lang ->> 'title', '')), 'A') ||
         setweight(to_tsvector(config, coalesce(snapshot -> lang ->> 'excerpt', '')), 'B') ||
         setweight(jsonb_to_tsvector(config,
           coalesce(jsonb_path_query_array(snapshot -> lang -> 'body',
             'lax $.** ? (@.type == "text").text'), '[]'::jsonb), '["string"]'::jsonb), 'C') ||
         setweight(to_tsvector(config, coalesce(snapshot -> 'author' ->> 'displayName', '')), 'B') ||
         setweight(jsonb_to_tsvector(config,
           CASE WHEN lang = 'en' THEN
             jsonb_path_query_array(snapshot, '$.categories[*].en.name') ||
             jsonb_path_query_array(snapshot, '$.tags[*].en.name')
           ELSE
             jsonb_path_query_array(snapshot, '$.categories[*].tr.name') ||
             jsonb_path_query_array(snapshot, '$.tags[*].tr.name')
           END, '["string"]'::jsonb), 'B');
$$;

CREATE INDEX idx_search_pages_en ON pages USING GIN (corp_page_search_vector('pg_catalog.english'::regconfig, title, body)) WHERE status = 'PUBLISHED' AND published_at IS NOT NULL;
CREATE INDEX idx_search_blocks_en ON page_blocks USING GIN (corp_block_search_vector('pg_catalog.english'::regconfig, data)) WHERE is_enabled AND schema_version = 1;
CREATE INDEX idx_search_blog_en ON blog_revisions USING GIN (corp_blog_search_vector('pg_catalog.english'::regconfig, snapshot, 'en')) WHERE state = 'PUBLISHED' AND retired_at IS NULL;

CREATE INDEX idx_search_pages_tr ON page_translations USING GIN (corp_page_search_vector('pg_catalog.turkish'::regconfig, title, body)) WHERE locale = 'tr';
CREATE INDEX idx_search_blocks_tr ON page_block_translations USING GIN (corp_block_search_vector('pg_catalog.turkish'::regconfig, data)) WHERE locale = 'tr' AND schema_version = 1;
CREATE INDEX idx_search_blog_tr ON blog_revisions USING GIN (corp_blog_search_vector('pg_catalog.turkish'::regconfig, snapshot, 'tr')) WHERE state = 'PUBLISHED' AND retired_at IS NULL;

-- Invoker rights. Capture the migration schema so isolated schema replay works too.
-- Bounded, deterministic candidate discovery, not the public ranking/pagination API.
CREATE FUNCTION corp_search_candidates(lang text, term text, max_candidates integer)
RETURNS TABLE(kind text, id uuid, slug text, revision_id uuid)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  WITH candidates AS (
    SELECT 'PAGE'::text AS kind, p.id, p.slug::text AS slug, NULL::uuid AS revision_id
    FROM pages p
    WHERE lang = 'en' AND char_length(term) BETWEEN 2 AND 160 AND numnode(plainto_tsquery('pg_catalog.english'::regconfig, term)) > 0 AND p.status = 'PUBLISHED' AND p.published_at IS NOT NULL
      AND corp_page_search_vector('pg_catalog.english'::regconfig, p.title, p.body) @@ plainto_tsquery('pg_catalog.english'::regconfig, term)
    UNION
    SELECT 'PAGE'::text, p.id, p.slug::text, NULL::uuid
    FROM page_blocks b
    JOIN pages p ON p.id = b.page_id
    WHERE lang = 'en' AND char_length(term) BETWEEN 2 AND 160 AND numnode(plainto_tsquery('pg_catalog.english'::regconfig, term)) > 0 AND p.status = 'PUBLISHED' AND p.published_at IS NOT NULL AND b.is_enabled AND b.schema_version = 1
      AND corp_block_search_vector('pg_catalog.english'::regconfig, b.data) @@ plainto_tsquery('pg_catalog.english'::regconfig, term)
    UNION
    SELECT 'BLOG'::text, r.post_id, l.slug::text, r.id
    FROM blog_revisions r
    JOIN blog_published_locales l ON l.post_id = r.post_id AND l.revision_id = r.id AND l.locale = 'en'
    JOIN blog_published_locales sibling ON sibling.post_id = r.post_id AND sibling.revision_id = r.id AND sibling.locale = 'tr'
    WHERE lang = 'en' AND char_length(term) BETWEEN 2 AND 160 AND numnode(plainto_tsquery('pg_catalog.english'::regconfig, term)) > 0 AND r.state = 'PUBLISHED' AND r.retired_at IS NULL
      AND l.slug = r.snapshot -> 'en' ->> 'slug'
      AND sibling.slug = r.snapshot -> 'tr' ->> 'slug'
      AND l.published_at = r.published_at AND sibling.published_at = r.published_at
      AND corp_blog_search_vector('pg_catalog.english'::regconfig, r.snapshot, 'en') @@ plainto_tsquery('pg_catalog.english'::regconfig, term)
    UNION
    SELECT 'PAGE'::text AS kind, p.id, t.slug::text AS slug, NULL::uuid AS revision_id
    FROM pages p JOIN page_translations t ON t.page_id = p.id AND t.locale = 'tr'
    WHERE lang = 'tr' AND char_length(term) BETWEEN 2 AND 160 AND numnode(plainto_tsquery('pg_catalog.turkish'::regconfig, term)) > 0 AND p.status = 'PUBLISHED' AND p.published_at IS NOT NULL
      AND corp_page_search_vector('pg_catalog.turkish'::regconfig, t.title, t.body) @@ plainto_tsquery('pg_catalog.turkish'::regconfig, term)
    UNION
    SELECT 'PAGE'::text, p.id, t.slug::text, NULL::uuid
    FROM page_blocks b JOIN page_block_translations bt ON bt.block_id = b.id AND bt.locale = 'tr' AND bt.schema_version = 1
    JOIN pages p ON p.id = b.page_id JOIN page_translations t ON t.page_id = p.id AND t.locale = 'tr'
    WHERE lang = 'tr' AND char_length(term) BETWEEN 2 AND 160 AND numnode(plainto_tsquery('pg_catalog.turkish'::regconfig, term)) > 0 AND p.status = 'PUBLISHED' AND p.published_at IS NOT NULL AND b.is_enabled AND b.schema_version = 1
      AND corp_block_search_vector('pg_catalog.turkish'::regconfig, bt.data) @@ plainto_tsquery('pg_catalog.turkish'::regconfig, term)
    UNION
    SELECT 'BLOG'::text, r.post_id, l.slug::text, r.id
    FROM blog_revisions r
    JOIN blog_published_locales l ON l.post_id = r.post_id AND l.revision_id = r.id AND l.locale = 'tr'
    JOIN blog_published_locales sibling ON sibling.post_id = r.post_id AND sibling.revision_id = r.id AND sibling.locale = 'en'
    WHERE lang = 'tr' AND char_length(term) BETWEEN 2 AND 160 AND numnode(plainto_tsquery('pg_catalog.turkish'::regconfig, term)) > 0 AND r.state = 'PUBLISHED' AND r.retired_at IS NULL
      AND l.slug = r.snapshot -> 'tr' ->> 'slug'
      AND sibling.slug = r.snapshot -> 'en' ->> 'slug'
      AND l.published_at = r.published_at AND sibling.published_at = r.published_at
      AND corp_blog_search_vector('pg_catalog.turkish'::regconfig, r.snapshot, 'tr') @@ plainto_tsquery('pg_catalog.turkish'::regconfig, term)
  )
  SELECT c.kind, c.id, c.slug, c.revision_id FROM candidates c
  ORDER BY c.kind, c.id
  LIMIT LEAST(GREATEST(coalesce(max_candidates, 1), 1), 100);
$$;
COMMIT;
