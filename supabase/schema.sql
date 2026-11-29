-- B2B AI Engine — Prospecting & Automation
-- Complete PostgreSQL Schema + Supabase Realtime setup

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Campaigns table
CREATE TABLE IF NOT EXISTS campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  base_pitch text NOT NULL,
  platform text NOT NULL CHECK (platform IN ('linkedin', 'instagram', 'x', 'email')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Prospects table
CREATE TABLE IF NOT EXISTS prospects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid REFERENCES campaigns(id) ON DELETE SET NULL,
  name text NOT NULL,
  handle_or_url text NOT NULL,
  platform text NOT NULL CHECK (platform IN ('linkedin', 'instagram', 'x', 'email')),
  bio_context text NOT NULL DEFAULT '',
  personalized_pitch text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'replied', 'booked', 'archived')),
  sentiment text NOT NULL DEFAULT 'neutral' CHECK (sentiment IN ('hot', 'skeptical', 'not_interested', 'neutral')),
  last_contacted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Messages table
CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id uuid NOT NULL REFERENCES prospects(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('outbound', 'inbound')),
  platform text NOT NULL CHECK (platform IN ('linkedin', 'instagram', 'x', 'email')),
  content text NOT NULL,
  ai_suggestions jsonb,
  sent_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Push Subscriptions table
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_name text NOT NULL,
  subscription_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes for query performance
CREATE INDEX IF NOT EXISTS prospects_campaign_id_idx ON prospects (campaign_id);
CREATE INDEX IF NOT EXISTS prospects_status_idx ON prospects (status);
CREATE INDEX IF NOT EXISTS prospects_last_contacted_at_idx ON prospects (last_contacted_at);
CREATE INDEX IF NOT EXISTS messages_prospect_id_idx ON messages (prospect_id);
CREATE INDEX IF NOT EXISTS messages_sent_at_idx ON messages (sent_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS push_subscriptions_endpoint_uidx
  ON push_subscriptions ((subscription_json->>'endpoint'));

-- Disable RLS for MVP single-user workspace
ALTER TABLE campaigns DISABLE ROW LEVEL SECURITY;
ALTER TABLE prospects DISABLE ROW LEVEL SECURITY;
ALTER TABLE messages DISABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions DISABLE ROW LEVEL SECURITY;

-- Enable Supabase Realtime for live cross-device updates
ALTER TABLE prospects REPLICA IDENTITY FULL;
ALTER TABLE messages REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE prospects, messages;
