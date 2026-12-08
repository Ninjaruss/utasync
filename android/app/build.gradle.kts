import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

// Release signing. The keystore and its passwords are NEVER in this repository: they come from
// `android/keystore.properties` (gitignored) or, for CI, from the environment. An upload key is
// the one build input that cannot be regenerated — lose it and this applicationId can never be
// updated again — so it lives wherever the owner keeps backups, not in version control.
//
// When nothing supplies them, `release` simply has no signingConfig and `assembleRelease`
// produces an unsigned APK. That keeps a contributor's and CI's build working: an unsigned
// release APK still proves the release variant compiles, which is what CI is checking.
val keystoreProperties = Properties().apply {
    val file = rootProject.file("keystore.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}

fun signingInput(property: String, variable: String): String? =
    (keystoreProperties.getProperty(property) ?: System.getenv(variable))?.takeIf { it.isNotBlank() }

val releaseStore = signingInput("storeFile", "UTASYNC_KEYSTORE_FILE")
val releaseStorePassword = signingInput("storePassword", "UTASYNC_KEYSTORE_PASSWORD")
val releaseKeyAlias = signingInput("keyAlias", "UTASYNC_KEY_ALIAS")
val releaseKeyPassword = signingInput("keyPassword", "UTASYNC_KEY_PASSWORD")
// All four or none: three out of four is a typo, and silently falling back to an unsigned build
// would hand someone an APK they cannot install and no reason why.
val releaseSigningInputs = listOf(releaseStore, releaseStorePassword, releaseKeyAlias, releaseKeyPassword)
val canSignRelease = releaseSigningInputs.all { it != null }
if (releaseSigningInputs.any { it != null } && !canSignRelease) {
    throw GradleException(
        "Incomplete release signing configuration: storeFile, storePassword, keyAlias and " +
            "keyPassword must all be set (android/keystore.properties or the UTASYNC_* " +
            "environment variables). See android/RELEASING.md.",
    )
}

android {
    namespace = "net.ninjaruss.utasync"
    compileSdk = 36
    buildToolsVersion = "36.0.0"

    defaultConfig {
        applicationId = "net.ninjaruss.utasync"
        minSdk = 26
        targetSdk = 36
        versionCode = 4
        versionName = "0.3.1"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        if (canSignRelease) {
            create("release") {
                storeFile = file(releaseStore!!)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        debug {
            // Test beside the published app instead of replacing its signed package and data.
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-dev"
        }
        release {
            // Null when no keystore is supplied; the build then produces an unsigned APK.
            signingConfig = signingConfigs.findByName("release")
            // R8 stays off for the first release. Room, Kuromoji and Media3 all reach for
            // classes and resources by name, so shrinking needs keep rules proved on a device
            // before it can be trusted — and an app that crashes only in the release variant is
            // the worst bug to find. Turning it on is its own change, with its own run.
            isMinifyEnabled = false
        }
    }

    buildFeatures { compose = true }

    packaging {
        // A library module's packaging block does not apply to the consuming app's APK, so
        // :japanese's block is mirrored here: Kuromoji's two jars each carry these files and
        // the merge fails on the duplicates.
        resources.excludes += listOf("META-INF/CONTRIBUTORS.md")
        resources.pickFirsts += listOf("META-INF/LICENSE.md")
    }
}

kotlin {
    jvmToolchain(17)
    compilerOptions { allWarningsAsErrors = true }
}

dependencies {
    implementation(project(":align"))
    implementation(project(":data"))
    implementation(project(":japanese"))
    implementation(project(":playback"))
    implementation(project(":prepare"))

    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.material3)
    implementation(libs.compose.ui.tooling.preview)
    debugImplementation(libs.compose.ui.tooling)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.core.ktx)
    implementation(libs.kotlinx.coroutines.android)

    testImplementation(libs.junit)
    androidTestImplementation(libs.androidx.test.runner)
    androidTestImplementation(libs.junit)
}
