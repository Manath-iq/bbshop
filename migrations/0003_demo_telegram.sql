-- Only verified Telegram initData may populate this private recipient mapping.
ALTER TABLE order_widgets ADD COLUMN message_kind TEXT NOT NULL DEFAULT 'widget';
CREATE TABLE telegram_recipients (
  uid TEXT PRIMARY KEY,
  telegram_id TEXT NOT NULL UNIQUE
);

DROP TRIGGER widget_created;
CREATE TRIGGER widget_created AFTER INSERT ON orders WHEN NEW.notify BEGIN
  INSERT INTO order_widgets(oid,state) VALUES(NEW.id,
    CASE WHEN NEW.scope='live' OR EXISTS(SELECT 1 FROM telegram_recipients WHERE uid=NEW.uid)
      THEN 'queued' ELSE 'demo' END);
END;
DROP TRIGGER widget_changed;
CREATE TRIGGER widget_changed AFTER UPDATE OF version ON orders WHEN NEW.notify BEGIN
  INSERT INTO order_widgets(oid,state) VALUES(NEW.id,
    CASE WHEN NEW.scope='live' OR EXISTS(SELECT 1 FROM telegram_recipients WHERE uid=NEW.uid)
      THEN 'queued' ELSE 'demo' END)
  ON CONFLICT(oid) DO UPDATE SET state=excluded.state,attempts=0,next=0;
END;

DROP TRIGGER history;
CREATE TRIGGER history AFTER UPDATE OF version ON orders BEGIN
  INSERT INTO events(oid,status,reason,at,version) VALUES(NEW.id,NEW.status,NEW.reason,NEW.updated,NEW.version);
  INSERT INTO notifications(oid,version,state)
  SELECT NEW.id,NEW.version,CASE WHEN NEW.scope='live' OR EXISTS(SELECT 1 FROM telegram_recipients WHERE uid=NEW.uid) THEN 'queued' ELSE 'demo' END
  WHERE NEW.notify AND ((OLD.status<>NEW.status AND NEW.status IN ('accepted','ready','cancelled','rejected')) OR abs(NEW.eta-OLD.eta)>=300000);
END;
