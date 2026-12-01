package net.ninjaruss.utasync.data

import android.content.Context
import androidx.room.Room
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * [SongDao.deleteSong] is a delete that relies on three `onDelete = CASCADE` declarations to take
 * the song's lines, pins and alignment runs with it. "Room will cascade" is a claim about the
 * schema Room generated, not about the Kotlin, so it is checked against a real database — rows
 * left behind would point at a song id that no longer exists.
 */
class DeleteSongTest {
    private fun withDao(block: suspend (SongDao) -> Unit) = runBlocking {
        val context: Context = InstrumentationRegistry.getInstrumentation().targetContext
        val db = Room.inMemoryDatabaseBuilder(context, UtasyncDatabase::class.java).build()
        try { block(db.songDao()) } finally { db.close() }
    }

    private suspend fun SongDao.songWithEverything(): Long {
        val id = insertSong(SongEntity(title = "t", audioUri = "content://x", createdAtMs = 0))
        replaceLines(id, (0..2).map { LineEntity(id, it, "l$it", 1_000L * it, null) })
        upsertUser(AnchorEntity(id, 1, 2_000, "user"))
        insertRun(AlignmentRunEntity(songId = id, method = "lrc-as-is", modelSha256 = null, createdAtMs = 0, summaryJson = "{}"))
        return id
    }

    @Test fun deletingASongTakesItsLinesPinsAndRunsWithIt() = withDao { dao ->
        val id = dao.songWithEverything()

        dao.deleteSong(id)

        assertNull(dao.song(id))
        assertTrue(dao.observeLines(id).first().isEmpty())
        assertTrue(dao.anchors(id).isEmpty())
        // A line-count row survives only while lines do, so its absence is the cascade's own word.
        assertNull(dao.observeLineCounts().first().firstOrNull { it.songId == id })
    }

    @Test fun deletingOneSongLeavesAnotherSongWhole() = withDao { dao ->
        val doomed = dao.songWithEverything()
        val kept = dao.songWithEverything()

        dao.deleteSong(doomed)

        assertEquals(listOf(kept), dao.observeSongs().first().map { it.id })
        assertEquals(3, dao.observeLines(kept).first().size)
        assertEquals(listOf(1), dao.anchors(kept).map { it.lineIndex })
    }

    @Test fun deletingASongThatIsAlreadyGoneIsNotAnError() = withDao { dao ->
        // Two taps on the same row, or a stale snapshot. It must be a no-op, not a crash.
        val id = dao.songWithEverything()
        dao.deleteSong(id)
        dao.deleteSong(id)
        assertNull(dao.song(id))
    }
}
