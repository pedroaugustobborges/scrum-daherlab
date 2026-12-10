-- Project-level participation: stores which team members actually participate
-- in a given project, along with their project-specific role.
-- Roles live on the project (not on the team), so the same person can be
-- a Scrum Master in one project and a Developer in another.

CREATE TABLE IF NOT EXISTS project_members (
  id          uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id  uuid        NOT NULL REFERENCES projects(id)  ON DELETE CASCADE,
  user_id     uuid        NOT NULL REFERENCES profiles(id)  ON DELETE CASCADE,
  role        text        NOT NULL DEFAULT 'developer',
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, user_id)
);

-- Enable Row-Level Security
ALTER TABLE project_members ENABLE ROW LEVEL SECURITY;

-- Allow any authenticated user to manage project members
CREATE POLICY "Authenticated users can manage project members"
  ON project_members
  FOR ALL
  USING  (auth.role() = 'authenticated')
  WITH CHECK (auth.role() = 'authenticated');

-- Fast lookups by project (most common query)
CREATE INDEX IF NOT EXISTS idx_project_members_project_id ON project_members (project_id);
-- Fast lookups by user (dashboard workload queries)
CREATE INDEX IF NOT EXISTS idx_project_members_user_id    ON project_members (user_id);
