package net.ninjaruss.utasync.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.TypeConverters
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

@Database(
    entities = [SongEntity::class, LineEntity::class, AnchorEntity::class, AlignmentRunEntity::class, DictionaryEntity::class, PracticePassage::class],
    version = 2,
    exportSchema = true,
)
@TypeConverters(GlossConverter::class)
abstract class UtasyncDatabase : RoomDatabase() {
    abstract fun songDao(): SongDao

    abstract fun dictionaryDao(): DictionaryDao
    abstract fun practiceDao(): PracticeDao

    companion object {
        val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("""CREATE TABLE IF NOT EXISTS `practice_passages` (
                    `songId` INTEGER NOT NULL, `firstLineIndex` INTEGER NOT NULL,
                    `lastLineIndex` INTEGER NOT NULL, `startMs` INTEGER NOT NULL,
                    `endMs` INTEGER NOT NULL, `lyricsFingerprint` TEXT NOT NULL,
                    `audioUriSnapshot` TEXT NOT NULL, PRIMARY KEY(`songId`),
                    FOREIGN KEY(`songId`) REFERENCES `songs`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE
                )""".trimIndent())
            }
        }
        /** The prebuilt file holding every table, the dictionary filled in. See [seedBuilder]. */
        const val SEED_ASSET = "utasync-seed.db"

        fun create(context: Context): UtasyncDatabase = seedBuilder(context, "utasync.db").build()

        /**
         * `createFromAsset` copies the whole file on first creation, so the asset must hold every
         * table of this schema, not only the dictionary: `scripts/build-japanese-db.mjs` builds it
         * from the exported schema in `data/schemas`, and `tests/scripts` fails if the two drift.
         */
        fun seedBuilder(context: Context, name: String): RoomDatabase.Builder<UtasyncDatabase> =
            Room.databaseBuilder(context.applicationContext, UtasyncDatabase::class.java, name)
                .addMigrations(MIGRATION_1_2)
                .createFromAsset(SEED_ASSET)
    }
}
