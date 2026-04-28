ALTER TABLE participants ADD COLUMN previous_builds_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE participants ADD COLUMN domain_expertise TEXT NOT NULL DEFAULT '';
ALTER TABLE participants ADD COLUMN ai_workflow TEXT NOT NULL DEFAULT 'ai_native_prototyper';
