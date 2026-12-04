package net.ninjaruss.utasync.data

import android.database.sqlite.SQLiteDatabase
import androidx.room.Room
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class PracticeMigrationTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val testContext = InstrumentationRegistry.getInstrumentation().context

    @Test fun releaseV1UpgradePreservesSongsLinesPinsDictionaryAndRuns() = runBlocking {
        val name = "practice-migration-test.db"
        context.deleteDatabase(name)
        val path = context.getDatabasePath(name).also { it.parentFile!!.mkdirs() }
        val schema = JSONObject(testContext.assets.open("net.ninjaruss.utasync.data.UtasyncDatabase/1.json")
            .bufferedReader().use { it.readText() }).getJSONObject("database")
        SQLiteDatabase.openOrCreateDatabase(path, null).use { old ->
            val entities = schema.getJSONArray("entities")
            for (i in 0 until entities.length()) {
                val e = entities.getJSONObject(i)
                old.execSQL(e.getString("createSql").replace("\${TABLE_NAME}", e.getString("tableName")))
                val indices = e.getJSONArray("indices")
                for (j in 0 until indices.length()) old.execSQL(indices.getJSONObject(j).getString("createSql")
                    .replace("\${TABLE_NAME}", e.getString("tableName")))
            }
            val setup = schema.getJSONArray("setupQueries")
            for (i in 0 until setup.length()) old.execSQL(setup.getString(i))
            old.execSQL("INSERT INTO songs VALUES (1,'original','artist','file:demo',9000,'paste','done',10)")
            old.execSQL("INSERT INTO lines VALUES (1,0,'original demo',1000,NULL,NULL)")
            old.execSQL("INSERT INTO anchors VALUES (1,0,1234,'user',42)")
            old.execSQL("INSERT INTO alignment_runs VALUES (1,1,'lrc-as-is',NULL,12,'{}')")
            old.execSQL("INSERT INTO dictionary VALUES ('demo','demo',NULL,'original meaning',0)")
            old.version = 1
        }
        val db = Room.databaseBuilder(context, UtasyncDatabase::class.java, name)
            .addMigrations(UtasyncDatabase.MIGRATION_1_2).build()
        try {
            val dao = db.songDao()
            assertEquals("original", dao.song(1)?.title)
            assertEquals(1234L, dao.anchors(1).single().timeMs)
            assertEquals(42L, dao.anchors(1).single().writtenAtMs)
            val lines = dao.observeLines(1).first()
            assertEquals("original demo", lines.single().text)
            assertEquals(1000L, lines.single().startMs)
            db.openHelper.readableDatabase.query("SELECT glosses FROM dictionary").use {
                assertTrue(it.moveToFirst()); assertEquals("original meaning", it.getString(0))
            }
            db.openHelper.readableDatabase.query("SELECT COUNT(*) FROM alignment_runs").use {
                assertTrue(it.moveToFirst()); assertEquals(1, it.getInt(0))
            }
            val p = PracticePassage(1, 0, 0, 0, 2000, lyricsFingerprint(lines), "file:demo")
            db.practiceDao().savePassage(p)
            assertEquals(p, db.practiceDao().observePassage(1).first())
            // Creating/forgetting a practice selection must not alter a single lyric timing.
            db.practiceDao().deletePassage(1)
            assertEquals(1234L, dao.anchors(1).single().timeMs)
            db.practiceDao().savePassage(p)
            dao.deleteSong(1)
            assertNull(db.practiceDao().observePassage(1).first())
        } finally { db.close(); context.deleteDatabase(name) }
    }

    @Test fun freshSeedHasTheMigratedShapeAndBundledDictionary() = runBlocking {
        val name = "practice-seed-test.db"
        context.deleteDatabase(name)
        val db = UtasyncDatabase.seedBuilder(context, name).build()
        try {
            assertNull(db.practiceDao().observePassage(1).first())
            db.openHelper.readableDatabase.query("SELECT COUNT(*) FROM dictionary").use {
                assertTrue(it.moveToFirst()); assertTrue(it.getInt(0) > 0)
            }
        } finally { db.close(); context.deleteDatabase(name) }
    }
}
