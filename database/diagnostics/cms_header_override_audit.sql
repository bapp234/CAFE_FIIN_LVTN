-- Read-only audit. No UPDATE/DELETE: retain all published CMS content.
-- Run: .\run_sql.ps1 -SqlFile .\diagnostics\cms_header_override_audit.sql
SET NOCOUNT ON;

WITH OverridePages AS (
    SELECT PageCode, ContentJson FROM dbo.CmsStaticPages
    WHERE PageCode LIKE N'CMS[_]OVERRIDES[_]%'
), Entries AS (
    SELECT p.PageCode, j.[key]
    FROM OverridePages AS p
    CROSS APPLY OPENJSON(CASE WHEN ISJSON(p.ContentJson) = 1 THEN p.ContentJson ELSE N'{}' END) AS j
)
SELECT (SELECT COUNT(*) FROM OverridePages) AS OverridePages,
       (SELECT COUNT(*) FROM Entries) AS OverrideEntries,
       (SELECT COUNT(*) FROM (
           SELECT PageCode, [key] FROM Entries GROUP BY PageCode, [key] HAVING COUNT(*) > 1
       ) AS duplicates) AS DuplicateKeyGroups,
       (SELECT COUNT(*) FROM Entries WHERE [key] LIKE N'GLOBAL[_]HEADER::%') AS LegacyHeaderEntries;

-- OPENJSON preserves duplicate properties, unlike JSON.parse in the browser.
SELECT p.PageCode, j.[key] AS OverrideKey, COUNT(*) AS DuplicateCount
FROM dbo.CmsStaticPages AS p
CROSS APPLY OPENJSON(CASE WHEN ISJSON(p.ContentJson) = 1 THEN p.ContentJson ELSE N'{}' END) AS j
WHERE p.PageCode LIKE N'CMS[_]OVERRIDES[_]%'
GROUP BY p.PageCode, j.[key]
HAVING COUNT(*) > 1;

-- Same key in GLOBAL and PAGE can apply twice; review both values before repair.
SELECT g.PageCode AS GlobalPage, p.PageCode AS PageOverride,
       gj.[key] AS OverrideKey, gj.value AS GlobalValue, pj.value AS PageValue
FROM dbo.CmsStaticPages AS g
CROSS APPLY OPENJSON(CASE WHEN ISJSON(g.ContentJson) = 1 THEN g.ContentJson ELSE N'{}' END) AS gj
JOIN dbo.CmsStaticPages AS p ON p.PageCode LIKE N'CMS[_]OVERRIDES[_]%'
    AND p.PageCode <> N'CMS_OVERRIDES_GLOBAL'
CROSS APPLY OPENJSON(CASE WHEN ISJSON(p.ContentJson) = 1 THEN p.ContentJson ELSE N'{}' END) AS pj
WHERE g.PageCode = N'CMS_OVERRIDES_GLOBAL' AND gj.[key] = pj.[key];

-- Legacy header keys are ambiguous: do not bulk-delete or copy them to Storefront.
SELECT p.PageCode, j.[key] AS LegacyHeaderKey, j.value AS SavedValue
FROM dbo.CmsStaticPages AS p
CROSS APPLY OPENJSON(CASE WHEN ISJSON(p.ContentJson) = 1 THEN p.ContentJson ELSE N'{}' END) AS j
WHERE p.PageCode LIKE N'CMS[_]OVERRIDES[_]%'
  AND j.[key] LIKE N'GLOBAL[_]HEADER::%'
ORDER BY p.PageCode, j.[key];
