package com.spotshield.app

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import com.google.common.truth.Truth.assertThat
import org.junit.Before
import org.junit.Test

class CssEditorTest {
    private lateinit var context: Context

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext<Context>()
        SpotShieldStore.clearSnippetsAndCssForTest(context)
    }

    @Test
    fun testSnippetsSaveAndLoad() {
        val testSnippets = """
            .custom-button { background: red; }
            .custom-header { font-size: 20px; }
        """.trimIndent()

        SpotShieldStore.setSnippets(context, testSnippets)
        val loaded = SpotShieldStore.getSnippets(context)

        assertThat(loaded).isEqualTo(testSnippets)
    }

    @Test
    fun testCustomCssSaveAndLoad() {
        val testCss = """
            :root { --spice-primary: #FF0000; }
            .player { border-radius: 0; }
        """.trimIndent()

        SpotShieldStore.setCustomCSS(context, testCss)
        val loaded = SpotShieldStore.getCustomCSS(context)

        assertThat(loaded).isEqualTo(testCss)
    }

    @Test
    fun testEmptySnippetsReturnsEmptyString() {
        val loaded = SpotShieldStore.getSnippets(context)
        assertThat(loaded).isEqualTo("")
    }

    @Test
    fun testEmptyCustomCssReturnsEmptyString() {
        val loaded = SpotShieldStore.getCustomCSS(context)
        assertThat(loaded).isEqualTo("")
    }

    @Test
    fun testSpecialCharactersInSnippets() {
        val testSnippets = """
            .emoji::before { content: "🎵"; }
            .unicode { font-family: "Noto Sans"; }
        """.trimIndent()

        SpotShieldStore.setSnippets(context, testSnippets)
        val loaded = SpotShieldStore.getSnippets(context)

        assertThat(loaded).isEqualTo(testSnippets)
    }
}
