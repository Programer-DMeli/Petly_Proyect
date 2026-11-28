package com.petly_app.ui.screen

import androidx.annotation.PluralsRes
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import com.petly_app.R
import com.petly_app.ui.auth.AccessIcons
import com.petly_app.ui.common.PetlyPattern
import com.petly_app.ui.common.petlyPattern

private val InactiveGreen = Color(0xFF4C6357)
private val FloatingGreen = Color(0xFF19765B)
private val TabInset = 5.dp
private val FloatingHeight = 64.dp
private val WarmBadge = Color(0xFFFFB483)
private val WarmBadgeText = Color(0xFF56270D)

@Composable
fun PetlyBottomNavigationBar(
    selectedTab: PetlyTab,
    unreadNotifications: Int = 0,
    unreadMessages: Int = 0,
    onSelectTab: (PetlyTab) -> Unit,
) {
    Box(
        Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        BoxWithConstraints(Modifier.widthIn(max = 520.dp).fillMaxWidth()) {
            val tabs = PetlyTab.entries
            val slotWidth = ((maxWidth - TabInset * 2) / tabs.size).coerceAtLeast(0.dp)
            val pawSize = minOf(FloatingHeight, slotWidth)
            val pawOffset by animateDpAsState(
                targetValue = TabInset + slotWidth * (selectedTab.ordinal + 0.5f) - pawSize / 2,
                animationSpec = spring(dampingRatio = 0.86f, stiffness = 450f),
                label = "Desplazamiento de la huella",
            )
            val interactions = remember { tabs.associateWith { MutableInteractionSource() } }
            val pressed by interactions.getValue(selectedTab).collectIsPressedAsState()
            val pressScale by animateFloatAsState(
                targetValue = if (pressed) 0.88f else 1f,
                animationSpec = spring(dampingRatio = 0.55f, stiffness = 650f),
                label = "Escala de pulsación",
            )

            Surface(
                modifier = Modifier.matchParentSize().padding(top = 25.dp),
                shape = RoundedCornerShape(30.dp),
                color = Color.White,
                shadowElevation = 6.dp,
            ) {
                Box(Modifier.petlyPattern(PetlyPattern.Navigation))
            }

            Box(
                Modifier.offset { IntOffset(pawOffset.roundToPx(), 0) }
                    .size(pawSize)
                    .zIndex(1f)
                    .testTag("FloatingPaw")
                    .background(ScreenMintBackground, CircleShape)
                    .padding(4.dp),
            ) {
                Surface(
                    modifier = Modifier.fillMaxSize().graphicsLayer {
                        scaleX = pressScale
                        scaleY = pressScale
                    },
                    shape = CircleShape,
                    color = FloatingGreen,
                    shadowElevation = 3.dp,
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(AccessIcons.Paw, contentDescription = null, tint = Color.White, modifier = Modifier.size(29.dp))
                    }
                }
            }

            Row(Modifier.fillMaxWidth().padding(horizontal = TabInset).selectableGroup()) {
                tabs.forEach { tab ->
                    val (label, icon) = when (tab) {
                        PetlyTab.INICIO -> "Inicio" to HomeIcons.HomeOutlined
                        PetlyTab.CATALOGO -> "Catálogo" to HomeIcons.Cat
                        PetlyTab.NOVEDADES -> "Novedades" to HomeIcons.Bell
                        PetlyTab.MENSAJES -> "Mensajes" to HomeIcons.Chat
                        PetlyTab.PERFIL -> "Perfil" to AccessIcons.Person
                    }
                    val unread = when (tab) {
                        PetlyTab.NOVEDADES -> unreadNotifications
                        PetlyTab.MENSAJES -> unreadMessages
                        else -> 0
                    }
                    FloatingNavItem(
                        label = label,
                        icon = icon,
                        selected = selectedTab == tab,
                        interactionSource = interactions.getValue(tab),
                        unreadCount = unread,
                        unreadPlural = if (tab == PetlyTab.MENSAJES) R.plurals.mensajes_sin_leer else R.plurals.avisos_sin_leer,
                    ) { onSelectTab(tab) }
                }
            }
        }
    }
}

@Composable
private fun RowScope.FloatingNavItem(
    label: String,
    icon: ImageVector,
    selected: Boolean,
    interactionSource: MutableInteractionSource,
    unreadCount: Int,
    @PluralsRes unreadPlural: Int,
    onClick: () -> Unit,
) {
    val ink by animateColorAsState(
        if (selected) PetlyDarkGreen else InactiveGreen,
        label = "Color de navegación",
    )
    val unreadDescription = if (unreadCount > 0) pluralStringResource(unreadPlural, unreadCount, unreadCount)
    else null

    Column(
        modifier = Modifier
            .weight(1f)
            .selectable(
                selected = selected,
                interactionSource = interactionSource,
                indication = ripple(bounded = false, radius = 28.dp, color = PetlyDarkGreen),
                role = Role.Tab,
                onClick = onClick,
            )
            .semantics { if (unreadDescription != null) stateDescription = unreadDescription }
            .padding(bottom = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            modifier = Modifier.height(FloatingHeight).fillMaxWidth().padding(top = 14.dp),
            contentAlignment = Alignment.Center,
        ) {
            BadgedBox(badge = {
                if (unreadCount > 0) {
                    Badge(
                        modifier = Modifier.offset(x = if (selected) 14.dp else 0.dp)
                            .border(1.dp, Color.White, CircleShape)
                            .clearAndSetSemantics {},
                        containerColor = WarmBadge,
                        contentColor = WarmBadgeText,
                    ) {
                        Text(if (unreadCount > 99) "99+" else unreadCount.toString())
                    }
                }
            }) {
                Box(Modifier.size(32.dp), contentAlignment = Alignment.Center) {
                    if (!selected) {
                        Icon(icon, contentDescription = null, tint = ink, modifier = Modifier.size(24.dp))
                    }
                }
            }
        }
        Spacer(Modifier.height(4.dp))
        Text(
            text = label,
            fontSize = 11.sp,
            lineHeight = 14.sp,
            textAlign = TextAlign.Center,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            color = ink,
        )
    }
}
