package com.petly_app

import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.test.platform.app.InstrumentationRegistry
import com.petly_app.ui.screen.PetlyBottomNavigationBar
import com.petly_app.ui.screen.PetlyTab
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class PetlyBottomNavigationBarTest {
    @get:Rule val compose = createComposeRule()

    @Test
    fun switchesTabsAndAnnouncesUnreadCounts() {
        val selected = mutableStateOf(PetlyTab.INICIO)
        val resources = InstrumentationRegistry.getInstrumentation().targetContext.resources
        compose.setContent {
            MaterialTheme {
                PetlyBottomNavigationBar(
                    selectedTab = selected.value,
                    unreadNotifications = 3,
                    unreadMessages = 2,
                    onSelectTab = { selected.value = it },
                )
            }
        }

        val paw = compose.onNodeWithTag("FloatingPaw")
        val inicio = compose.onNodeWithText("Inicio")
        inicio.assertIsSelected()
        val start = paw.centerX()
        assertEquals(inicio.centerX(), start, 1f)
        val novedades = compose.onNodeWithText("Novedades")
        novedades.assert(SemanticsMatcher.expectValue(
            SemanticsProperties.StateDescription,
            resources.getQuantityString(R.plurals.avisos_sin_leer, 3, 3),
        ))
        compose.mainClock.autoAdvance = false
        novedades.performClick()
        compose.mainClock.advanceTimeBy(96)
        val during = paw.centerX()
        val end = novedades.centerX()
        assertTrue(during > start && during < end)
        compose.mainClock.autoAdvance = true
        novedades.assertIsSelected()
        assertEquals(end, paw.centerX(), 1f)

        val mensajes = compose.onNodeWithText("Mensajes")
        mensajes.assert(SemanticsMatcher.expectValue(
            SemanticsProperties.StateDescription,
            resources.getQuantityString(R.plurals.mensajes_sin_leer, 2, 2),
        ))
        mensajes.performClick().assertIsSelected()

        compose.onNodeWithText("Perfil").performClick().assertIsSelected()
        val catalogo = compose.onNodeWithText("Catálogo")
        catalogo.performClick().assertIsSelected()
        assertEquals(catalogo.centerX(), paw.centerX(), 1f)
    }

    private fun SemanticsNodeInteraction.centerX(): Float =
        getUnclippedBoundsInRoot().let { (it.left.value + it.right.value) / 2 }
}
