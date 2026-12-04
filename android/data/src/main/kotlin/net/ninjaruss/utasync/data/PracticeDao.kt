package net.ninjaruss.utasync.data

import androidx.room.Dao
import androidx.room.Query
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

/** Practice selections have a separate write surface from the song's irreplaceable timing pins. */
@Dao
abstract class PracticeDao {
    @Query("SELECT * FROM practice_passages WHERE songId = :songId")
    abstract fun observePassage(songId: Long): Flow<PracticePassage?>

    @Upsert
    abstract suspend fun savePassage(passage: PracticePassage)

    @Query("DELETE FROM practice_passages WHERE songId = :songId")
    abstract suspend fun deletePassage(songId: Long)
}
