-- Manual opt-in DDL, NOT executed on application startup.
CREATE TABLE IF NOT EXISTS ddcost_quote_search_state (
  quote_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  version INT NOT NULL,
  fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL
);
CREATE TABLE IF NOT EXISTS ddcost_quote_search_gram (
  gram VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  quote_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (gram, quote_id),
  KEY ddcost_quote_search_gram_quote (quote_id)
);
-- Before adding, check SHOW INDEX FROM quotes for an equivalent index.
-- Run separately if absent (not idempotent on all MySQL-compatible versions):
-- CREATE INDEX ddcost_quotes_created_id ON quotes (createdAt, id);
