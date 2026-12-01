package net.ninjaruss.utasync.ui

import net.ninjaruss.utasync.japanese.JaToken
import net.ninjaruss.utasync.japanese.Ruby
import net.ninjaruss.utasync.japanese.Sense
import net.ninjaruss.utasync.japanese.WordInfo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * One analysed word, for tests. Invented text only: no song lyrics anywhere in this repository
 * (CLAUDE.md rule 6).
 */
internal fun testWord(
    surface: String,
    reading: String? = null,
    start: Int = 0,
    pos: String = "名詞",
    alternates: List<String> = emptyList(),
    senses: List<Sense> = emptyList(),
    role: String? = null,
): WordInfo = WordInfo(
    token = JaToken(surface, reading, pos, null, null, null, null, start),
    ruby = reading?.let { Ruby(surface, it, alternates) },
    senses = senses,
    role = role,
)

/** The words of an invented line, with the start offsets the tokeniser would give them. */
internal fun testLine(vararg pairs: Pair<String, String?>): List<WordInfo> {
    var at = 0
    return pairs.map { (surface, reading) ->
        testWord(surface, reading, start = at).also { at += surface.length }
    }
}

class RubyLayoutTest {
    // 空 (そら) は 青い (あおい) — invented, and the readings are unambiguous.
    private val sky = testLine("空" to "そら", "は" to "は", "青い" to "あおい")

    @Test fun `a line too long for one row breaks between words, never inside a ruby group`() {
        // Each word is 10 wide; the row holds 25. Widths are supplied, so this test measures the
        // breaking rule and nothing about fonts.
        val runs = rubyRuns(sky, maxWidth = 25f) { 10f }

        assertEquals(listOf(listOf(sky[0], sky[1]), listOf(sky[2])), runs)
        // Nothing lost, nothing reordered, nothing split: a word is the unit, so a break can
        // never fall between a base and the ruby above it.
        assertEquals(sky, runs.flatten())
        assertTrue(runs.all { it.size * 10f <= 25f })
    }

    @Test fun `a word wider than the whole row gets its own run rather than being dropped`() {
        val runs = rubyRuns(sky, maxWidth = 5f) { 10f }
        assertEquals(3, runs.size)
        assertEquals(sky, runs.flatten())
    }

    @Test fun `a word's footprint is the wider of its base and its ruby`() {
        // This is why the breaking rule cannot be left to Compose's own text layout: ちから is
        // three half-width characters over a single-character base, so the ruby is what decides
        // where the row runs out.
        val wide = testWord("力", "ちから")
        val narrow = wide.copy(ruby = null)
        assertTrue(nominalWidthSp(wide) > nominalWidthSp(narrow))
        // And a base wider than its ruby keeps the base's width.
        assertEquals(nominalWidthSp(testWord("青い", "あおい").copy(ruby = null)), nominalWidthSp(testWord("青い", "あおい")), 0.01f)
    }

    @Test fun `a word with no reading occupies no ruby row`() {
        val kana = testLine("きみ" to null, "は" to null)
        assertFalse(runHasRuby(kana))
        // A kana word costs only its base: no ruby row is reserved above it.
        assertEquals(nominalWidthSp(kana[0].copy(ruby = null)), nominalWidthSp(kana[0]), 0.01f)
        // One word with a reading is enough to give the whole run its ruby row, so the words of
        // a run keep a common baseline.
        assertTrue(runHasRuby(kana + testWord("空", "そら")))
    }

    @Test fun `an all-ASCII line produces one run and no ruby`() {
        val latin = testLine("Hello" to null, "world" to null)
        val runs = rubyRuns(latin, maxWidth = 1_000f)
        assertEquals(1, runs.size)
        assertEquals(latin, runs.single())
        assertFalse(runHasRuby(runs.single()))
        // Not Japanese, so it is not a word to tap either (spec 7 item 8).
        assertFalse(isJapanese(latin[0].token.surface))
        assertTrue(isJapanese("空"))
        assertTrue(isJapanese("きみ"))
        assertTrue(isJapanese("カタカナ"))
    }

    @Test fun `a Latin word keeps the space the tokeniser dropped after it`() {
        // tokenize() drops blank surfaces, so "Hello world" arrives as two words with a gap
        // between their start offsets. Rendered word-by-word without that gap it reads as
        // "Helloworld"; the gap is restored from the offsets, and it is measured, so the row
        // that holds it accounts for it.
        var at = 0
        val latin = listOf("Hello", "world").map { testWord(it, start = at).also { _ -> at += it.length + 1 } }
        assertEquals("Hello ", spacedBase(latin, 0))
        assertEquals("world", spacedBase(latin, 1))
        // Japanese has no spaces to restore: consecutive offsets mean no gap.
        assertEquals("空", spacedBase(sky, 0))
    }

    @Test fun `an empty line produces no runs`() {
        assertEquals(emptyList<List<WordInfo>>(), rubyRuns(emptyList(), maxWidth = 100f))
    }
}

/**
 * The rule that stops a reading wider than its base from pushing the base characters apart.
 *
 * Seen on the emulator (2026-12-01): laid out as a column per word, ひかり over 光 made the one
 * character 光 as wide as three kana, so a line read 「朝の 光 が窓に差し込む」 — with gaps where
 * Japanese has none. Widths here are supplied, so these tests measure the rule and nothing about
 * fonts or devices.
 */
class RubyOverhangTest {
    /** A word's total footprint under the rule: what it will actually occupy in the row. */
    private fun footprint(base: List<Float>, ruby: List<Float>): List<Float> =
        rubyOverhangs(base, ruby).mapIndexed { i, o -> o.left + base[i] + o.right }

    @Test fun `a wide reading hangs over the kana beside it instead of widening its base`() {
        // 「朝の光が」 at the real proportions: a full-width character is 30 and ruby is drawn at
        // half size, so a kana above is 15. 光 read ひかり wants 45 and its base is 30; の and が
        // each have 15 to lend, which covers the 7.5 it overshoots on each side.
        val base = listOf(30f, 30f, 30f, 30f)
        val ruby = listOf(30f, 0f, 45f, 0f)
        // Every character keeps exactly one character of width: the gaps are gone.
        assertEquals(listOf(30f, 30f, 30f, 30f), footprint(base, ruby))
    }

    @Test fun `what no neighbour can lend, the word still claims for itself`() {
        // Both sides are themselves full, so there is nothing to borrow and the word keeps the
        // old behaviour. The worst case is what we had, never a clipped reading.
        val base = listOf(10f, 10f, 10f)
        val ruby = listOf(10f, 40f, 10f)
        assertEquals(listOf(10f, 40f, 10f), footprint(base, ruby))
    }

    @Test fun `a reading too wide even for its neighbours still shrinks the gap it leaves`() {
        // 60 over a 30 base with only 10-wide neighbours: 5 a side is all there is to borrow, so
        // the word still takes 50. Less than the 60 it used to take, and never more.
        val base = listOf(10f, 30f, 10f)
        val ruby = listOf(0f, 60f, 0f)
        assertEquals(listOf(10f, 50f, 10f), footprint(base, ruby))
    }

    @Test fun `a word at the start or end of the row lends from nobody`() {
        // This is what keeps the first and last word of a row on screen rather than half off it.
        val base = listOf(10f, 10f)
        val ruby = listOf(30f, 0f)
        val overhangs = rubyOverhangs(base, ruby)
        // Nothing to the left, so the whole left overshoot is the word's own width.
        assertEquals(10f, overhangs[0].left, 1e-4f)
        // The kana to the right lends half of itself, which covers the 10 needed only up to 5.
        assertEquals(5f, overhangs[0].right, 1e-4f)
    }

    @Test fun `two long readings side by side never reach into each other`() {
        // Each needs 10 a side and neither has slack, so both keep their full width: the readings
        // meet exactly, and nothing overlaps.
        val base = listOf(10f, 10f)
        val ruby = listOf(30f, 30f)
        assertEquals(listOf(30f, 30f), footprint(base, ruby))
    }

    @Test fun `a word never reaches over more than the convention allows`() {
        // A huge neighbour does not become a licence to hang a reading halfway across the line.
        val base = listOf(10f, 1000f)
        val ruby = listOf(200f, 0f)
        // Needs 95 a side; the right neighbour may lend 500, capped by the convention at 500.
        val overhangs = rubyOverhangs(base, ruby, maxLendFraction = 0.05f)
        // 5% of 1000 is 50, so 45 of the 95 is still the word's own.
        assertEquals(45f, overhangs[0].right, 1e-4f)
    }

    @Test fun `a word whose reading fits inside its base takes no extra room`() {
        assertEquals(listOf(RubyOverhang(0f, 0f), RubyOverhang(0f, 0f)), rubyOverhangs(listOf(30f, 30f), listOf(10f, 0f)))
    }

    @Test fun `a row never comes out wider than the breaking assumed`() {
        // rubyRuns breaks on the wider of base and ruby; if a word could ever occupy more than
        // that, a row would overflow the screen. It must hold for every shape of line.
        val base = listOf(10f, 30f, 5f, 80f, 12f)
        val ruby = listOf(60f, 0f, 40f, 20f, 0f)
        footprint(base, ruby).forEachIndexed { i, width ->
            assertTrue("word $i: $width", width <= maxOf(base[i], ruby[i]) + 1e-4f)
        }
    }

    @Test fun `an empty line has no words to place`() {
        assertEquals(emptyList<RubyOverhang>(), rubyOverhangs(emptyList(), emptyList()))
    }
}
