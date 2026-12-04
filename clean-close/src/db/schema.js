/**
 * Forge SQL schema for Clean Close.
 *
 * Migrations are append-only: once one has shipped, never edit it. Add a new
 * entry at the end instead. The runner records which names have been applied
 * and skips them on later runs.
 */
export const MIGRATIONS = [
  [
    'v001_systems',
    `CREATE TABLE IF NOT EXISTS systems (
       service_key             VARCHAR(128) NOT NULL PRIMARY KEY,
       name                    VARCHAR(255) NOT NULL,
       financially_significant BOOLEAN      NOT NULL DEFAULT FALSE,
       owner_team_id           VARCHAR(128) NULL,
       created_at              DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
       updated_at              DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
     )`,
  ],
  [
    // Which close areas / close tasks depend on which service.
    'v002_dependencies',
    `CREATE TABLE IF NOT EXISTS dependencies (
       id                  BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
       service_key         VARCHAR(128) NOT NULL,
       close_area          VARCHAR(255) NOT NULL,
       close_task_template VARCHAR(255) NULL,
       KEY idx_dependencies_service (service_key)
     )`,
  ],
  [
    // One row per accounting period, e.g. id '2026-11'.
    'v003_periods',
    `CREATE TABLE IF NOT EXISTS periods (
       id                VARCHAR(16) NOT NULL PRIMARY KEY,
       close_start       DATE        NOT NULL,
       close_end         DATE        NOT NULL,
       freeze_rules_json JSON        NULL
     )`,
  ],
  [
    'v004_task_risks',
    `CREATE TABLE IF NOT EXISTS task_risks (
       task_key     VARCHAR(64) NOT NULL,
       period_id    VARCHAR(16) NOT NULL,
       state        VARCHAR(16) NOT NULL,
       reasons_json JSON        NULL,
       updated_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
       PRIMARY KEY (task_key, period_id)
     )`,
  ],
  [
    'v005_impact_questions',
    `CREATE TABLE IF NOT EXISTS impact_questions (
       id             BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
       issue_key      VARCHAR(64)  NOT NULL,
       period_id      VARCHAR(16)  NOT NULL,
       questions_json JSON         NOT NULL,
       answer_json    JSON         NULL,
       answered_by    VARCHAR(128) NULL,
       answered_at    DATETIME(3)  NULL,
       created_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
       UNIQUE KEY uq_impact_issue_period (issue_key, period_id)
     )`,
  ],
  [
    // Every change to a financially significant system, with its control evidence.
    'v006_changes',
    `CREATE TABLE IF NOT EXISTS changes (
       change_ref      VARCHAR(191) NOT NULL PRIMARY KEY,
       service_key     VARCHAR(128) NOT NULL,
       period_id       VARCHAR(16)  NOT NULL,
       source          VARCHAR(32)  NOT NULL,
       requested_by    VARCHAR(128) NULL,
       approved_by     VARCHAR(128) NULL,
       approved_at     DATETIME(3)  NULL,
       test_ref        VARCHAR(255) NULL,
       deployed_by     VARCHAR(128) NULL,
       deployed_at     DATETIME(3)  NULL,
       exceptions_json JSON         NULL,
       KEY idx_changes_period (period_id, service_key)
     )`,
  ],
  [
    // Append-only audit trail. Each row's hash covers the previous row's hash,
    // so any edit or deletion breaks the chain.
    'v007_events',
    `CREATE TABLE IF NOT EXISTS events (
       id           BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
       occurred_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
       kind         VARCHAR(64)  NOT NULL,
       subject_ref  VARCHAR(191) NULL,
       payload_json JSON         NULL,
       prev_hash    CHAR(64)     NULL,
       hash         CHAR(64)     NOT NULL
     )`,
  ],
  [
    // Generated evidence packs (Confluence pages) and their frozen hashes.
    'v008_packs',
    `CREATE TABLE IF NOT EXISTS packs (
       id            BIGINT      NOT NULL AUTO_INCREMENT PRIMARY KEY,
       period_id     VARCHAR(16) NOT NULL,
       kind          VARCHAR(16) NOT NULL,
       page_id       VARCHAR(64) NULL,
       snapshot_hash CHAR(64)    NOT NULL,
       created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
     )`,
  ],
  [
    // Extra names a service is known by (labels, components, repos, projects).
    'v009_systems_aliases',
    `ALTER TABLE systems ADD COLUMN aliases_json JSON NULL`,
  ],
  [
    // App-wide settings as JSON blobs: calendar, policy, project keys.
    'v010_settings',
    `CREATE TABLE IF NOT EXISTS settings (
       k          VARCHAR(64) NOT NULL PRIMARY KEY,
       v          JSON        NOT NULL,
       updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
     )`,
  ],
  [
    // Finance close tasks (Jira work items) and the close area each covers.
    'v011_close_tasks',
    `CREATE TABLE IF NOT EXISTS close_tasks (
       task_key   VARCHAR(64)  NOT NULL PRIMARY KEY,
       period_id  VARCHAR(16)  NOT NULL,
       close_area VARCHAR(255) NOT NULL,
       title      VARCHAR(255) NULL,
       KEY idx_close_tasks_period (period_id)
     )`,
  ],
  [
    // Incidents and bugs on financially significant services.
    'v012_findings',
    `CREATE TABLE IF NOT EXISTS findings (
       issue_key         VARCHAR(64)  NOT NULL PRIMARY KEY,
       period_id         VARCHAR(16)  NOT NULL,
       rule              VARCHAR(64)  NOT NULL,
       state             VARCHAR(32)  NOT NULL,
       title             VARCHAR(255) NULL,
       service_keys_json JSON         NOT NULL,
       close_areas_json  JSON         NOT NULL,
       window_json       JSON         NULL,
       updated_at        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
       KEY idx_findings_period (period_id)
     )`,
  ],
  [
    // Controller (and other) sign-offs recorded in Clean Close.
    'v013_signoffs',
    `CREATE TABLE IF NOT EXISTS signoffs (
       id         BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
       change_ref VARCHAR(191) NOT NULL,
       user_id    VARCHAR(128) NOT NULL,
       role       VARCHAR(32)  NOT NULL,
       decision   VARCHAR(16)  NOT NULL,
       at         DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
       KEY idx_signoffs_change (change_ref)
     )`,
  ],
  [
    'v014_changes_eval',
    `ALTER TABLE changes
       ADD COLUMN title          VARCHAR(255) NULL,
       ADD COLUMN during_close   VARCHAR(16)  NULL,
       ADD COLUMN evaluated_json JSON         NULL,
       ADD COLUMN updated_at     DATETIME(3)  NULL`,
  ],
  [
    'v015_impact_kind',
    `ALTER TABLE impact_questions
       ADD COLUMN kind    VARCHAR(16)  NULL,
       ADD COLUMN summary VARCHAR(512) NULL`,
  ],
  [
    // Evidence packs keep their full snapshot (so the hash can be re-verified),
    // where they were published, and who generated them.
    'v016_packs_snapshot',
    `ALTER TABLE packs
       ADD COLUMN snapshot_json JSON         NULL,
       ADD COLUMN page_url      VARCHAR(1024) NULL,
       ADD COLUMN created_by    VARCHAR(128) NULL`,
  ],
];
