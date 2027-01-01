CREATE TABLE jobs21(id TEXT PRIMARY KEY,source_sha TEXT NOT NULL,kind TEXT NOT NULL,state TEXT NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL,validation TEXT NOT NULL,request_sha TEXT,cost_cap_microusd INTEGER,raw_sha TEXT,error TEXT);
--> statement-breakpoint
CREATE TABLE job_events21(seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT NOT NULL,old_state TEXT,new_state TEXT NOT NULL,at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TRIGGER job_insert21 AFTER INSERT ON jobs21 BEGIN INSERT INTO job_events21(id,old_state,new_state,at) VALUES(NEW.id,NULL,NEW.state,NEW.updated); END;
--> statement-breakpoint
CREATE TRIGGER job_update21 AFTER UPDATE OF state ON jobs21 WHEN OLD.state<>NEW.state BEGIN INSERT INTO job_events21(id,old_state,new_state,at) VALUES(NEW.id,OLD.state,NEW.state,NEW.updated); END;
--> statement-breakpoint
CREATE TABLE looks21(id TEXT PRIMARY KEY,look TEXT NOT NULL,deleted INTEGER NOT NULL DEFAULT 0,updated INTEGER NOT NULL);
