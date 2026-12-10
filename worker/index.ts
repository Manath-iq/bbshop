import {app,type Env} from './base'
import './commerce'
import './personal'
import {deliver} from './telegram'
app.notFound(c=>c.json({error:{code:'NOT_FOUND',message:'Маршрут не найден'},requestId:c.get('rid')},404))
export default {fetch:app.fetch,async scheduled(_:ScheduledController,env:Env){await deliver(env);const now=Date.now();await env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE expires<?').bind(now),env.DB.prepare('DELETE FROM rate_limits WHERE expires<?').bind(now),env.DB.prepare('DELETE FROM telegram_updates WHERE at<?').bind(now-7*86400000)])}}
