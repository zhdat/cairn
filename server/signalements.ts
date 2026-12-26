// Modération des signalements : `node server/signalements.ts` les liste, `node server/signalements.ts effacer <id>` en retire un.
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync(join(process.env.DATA_DIR ?? 'data', 'comptes.db'), { timeout: 5000 })
db.exec('PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON')
const [action, id] = process.argv.slice(2)
if (action === 'effacer' && id) console.log(db.prepare('DELETE FROM reports WHERE id = ?').run(id).changes ? 'Effacé.' : 'Aucun signalement avec cet identifiant.')
else
  for (const r of db.prepare('SELECT id, day, kind, lat, lon, text, (SELECT count(*) FROM flags WHERE report = reports.id) AS flags FROM reports ORDER BY flags DESC, day DESC').all())
    console.log(`${r.id}  ${r.day}  ${r.kind}  ${r.lat},${r.lon}  abus : ${r.flags}  ${r.text}`)
db.close()
