CREATE TABLE order_widgets (
  oid TEXT PRIMARY KEY REFERENCES orders(id),
  message_id INTEGER,
  delivered_version INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'queued',
  attempts INTEGER NOT NULL DEFAULT 0,
  next INTEGER NOT NULL DEFAULT 0,
  lease TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0
);
CREATE TRIGGER widget_created AFTER INSERT ON orders WHEN NEW.notify BEGIN
  INSERT INTO order_widgets(oid,state) VALUES(NEW.id,CASE WHEN NEW.scope='live' THEN 'queued' ELSE 'demo' END);
END;
CREATE TRIGGER widget_changed AFTER UPDATE OF version ON orders WHEN NEW.notify BEGIN
  INSERT INTO order_widgets(oid,state) VALUES(NEW.id,CASE WHEN NEW.scope='live' THEN 'queued' ELSE 'demo' END)
  ON CONFLICT(oid) DO UPDATE SET state=excluded.state,attempts=0,next=0;
END;
