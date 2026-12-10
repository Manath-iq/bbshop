CREATE TABLE sessions (hash TEXT PRIMARY KEY, uid TEXT NOT NULL, scope TEXT NOT NULL, role TEXT NOT NULL, name TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE catalog(scope TEXT,kind TEXT,id TEXT,rank INTEGER,data TEXT NOT NULL,PRIMARY KEY(scope,kind,id));
CREATE TABLE orders(id TEXT PRIMARY KEY,scope TEXT NOT NULL,uid TEXT NOT NULL,day TEXT NOT NULL,num INTEGER NOT NULL,status TEXT DEFAULT 'pending',version INTEGER DEFAULT 1,start INTEGER,early INTEGER,eta INTEGER,requested INTEGER,total INTEGER,items TEXT NOT NULL,note TEXT,reason TEXT DEFAULT '',created INTEGER,updated INTEGER,notify INTEGER,idem TEXT,hash TEXT,UNIQUE(scope,day,num),UNIQUE(uid,idem));
CREATE INDEX queue ON orders(scope,status,start);
CREATE INDEX own_orders ON orders(uid,created);
CREATE TRIGGER reserve BEFORE INSERT ON orders WHEN EXISTS(SELECT 1 FROM orders WHERE scope=NEW.scope AND status IN ('pending','accepted','preparing') AND start<NEW.eta AND eta>NEW.start) BEGIN SELECT RAISE(ABORT,'slot_conflict'); END;
CREATE TRIGGER reschedule BEFORE UPDATE OF eta ON orders WHEN EXISTS(SELECT 1 FROM orders WHERE scope=NEW.scope AND id<>NEW.id AND status IN ('pending','accepted','preparing') AND start<NEW.eta AND eta>NEW.start) BEGIN SELECT RAISE(ABORT,'slot_conflict'); END;
CREATE TABLE events(seq INTEGER PRIMARY KEY,oid TEXT REFERENCES orders(id),status TEXT,reason TEXT,at INTEGER,version INTEGER,UNIQUE(oid,version));
CREATE TABLE notifications(id INTEGER PRIMARY KEY,oid TEXT,version INTEGER,state TEXT,attempts INTEGER DEFAULT 0,next INTEGER DEFAULT 0,lease INTEGER DEFAULT 0,UNIQUE(oid,version));
CREATE TRIGGER created AFTER INSERT ON orders BEGIN INSERT INTO events(oid,status,reason,at,version) VALUES(NEW.id,NEW.status,'',NEW.created,1);END;
CREATE TRIGGER history AFTER UPDATE OF version ON orders BEGIN
INSERT INTO events(oid,status,reason,at,version) VALUES(NEW.id,NEW.status,NEW.reason,NEW.updated,NEW.version);
INSERT INTO notifications(oid,version,state) SELECT NEW.id,NEW.version,CASE WHEN NEW.scope='live' THEN 'queued' ELSE 'demo' END WHERE NEW.notify AND ((OLD.status<>NEW.status AND NEW.status IN ('accepted','ready','cancelled','rejected')) OR abs(NEW.eta-OLD.eta)>=300000);
END;
CREATE TABLE records(uid TEXT,kind TEXT,id TEXT,day TEXT,data TEXT NOT NULL,PRIMARY KEY(uid,kind,id));
CREATE INDEX diary ON records(uid,kind,day);
CREATE TABLE telegram_updates(id INTEGER PRIMARY KEY,at INTEGER);
CREATE TABLE rate_limits(key TEXT PRIMARY KEY,n INTEGER,expires INTEGER);
CREATE TABLE shop_settings(scope TEXT PRIMARY KEY,opens INTEGER DEFAULT 8,closes INTEGER DEFAULT 22,closed INTEGER DEFAULT 0,buffer INTEGER DEFAULT 2);
