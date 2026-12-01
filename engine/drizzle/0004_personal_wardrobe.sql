CREATE TABLE wardrobe_items (owner TEXT NOT NULL,id TEXT NOT NULL,name TEXT NOT NULL,kind TEXT NOT NULL,created INTEGER NOT NULL, metadata TEXT NOT NULL,PRIMARY KEY(owner,id));
--> statement-breakpoint
CREATE TABLE wardrobe_outfits (owner TEXT PRIMARY KEY,top TEXT,trousers TEXT);
