package net.ninjaruss.utasync

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Until 2026-11-30 the app had no icon at all: `res/` held only `values/`, and the manifest
 * declared no `android:icon`, so it installed with the stock Android silhouette. Nothing failed —
 * an icon's absence is not a compile error and not a lint error at this severity, so the only
 * thing standing between the app and shipping anonymously was somebody noticing.
 *
 * The drawables are generated from `public/icon.svg` by `scripts/generate-android-icon.mjs`, the
 * same mark the PWA uses. This test holds the two ends of that together: the manifest points at
 * the icon, and the committed drawable still carries the outline the source SVG has. Regenerating
 * after changing the mark keeps it green; hand-editing either side does not.
 */
class LauncherIconTest {
    /** The unit-test working directory is not contractual, so look for the file from here up. */
    private fun repoFile(relative: String): File? =
        generateSequence(File("").absoluteFile) { it.parentFile }
            .map { File(it, relative) }
            .firstOrNull { it.isFile }

    private fun read(relative: String): String {
        val file = repoFile(relative)
        assertTrue("$relative not found from ${File("").absolutePath}", file != null)
        return file!!.readText()
    }

    @Test fun `the manifest declares a launcher icon`() {
        val manifest = read("android/app/src/main/AndroidManifest.xml")
        assertTrue(
            "the application must declare android:icon, or the app installs with the stock " +
                "Android silhouette:\n$manifest",
            manifest.contains("android:icon=\"@mipmap/ic_launcher\""),
        )
        assertTrue(
            "android:roundIcon keeps launchers that ask for a round variant from falling back " +
                "to the system default",
            manifest.contains("android:roundIcon=\"@mipmap/ic_launcher_round\""),
        )
    }

    @Test fun `the adaptive icon supplies all three layers`() {
        val adaptive = read("android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml")
        // minSdk is 26, so this file alone covers every supported device and no density-bucket
        // PNG is needed. The monochrome layer is what Android 13+ themed icons tint.
        for (layer in listOf("background", "foreground", "monochrome")) {
            assertTrue("the adaptive icon is missing its <$layer> layer:\n$adaptive", adaptive.contains("<$layer "))
        }
    }

    @Test fun `the generated drawable still carries the mark from public icon svg`() {
        val svg = read("public/icon.svg")
        val outlines = Regex("d=\"([^\"]+)\"").findAll(svg).map { it.groupValues[1] }.toSet()
        assertEquals(
            "public/icon.svg should hold the mark and its echo as one shared outline",
            1,
            outlines.size,
        )
        val foreground = read("android/app/src/main/res/drawable/ic_launcher_foreground.xml")
        assertTrue(
            "the launcher icon no longer matches public/icon.svg — run " +
                "`node scripts/generate-android-icon.mjs` rather than editing the generated XML",
            foreground.contains(outlines.first()),
        )
    }
}
