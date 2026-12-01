package com.petly_app.ui.screen

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import com.petly_app.ui.asistente.*
import com.petly_app.data.model.CatalogoFilters
import com.petly_app.data.model.CatalogoOptions
import com.petly_app.data.model.PerfilDraft
import com.petly_app.ui.catalogo.CatalogoScreen
import com.petly_app.ui.catalogo.CatalogoUiState
import com.petly_app.ui.perfil.CuestionarioScreen
import com.petly_app.ui.perfil.DisponibilidadUiState
import com.petly_app.ui.perfil.PerfilUiState
import com.petly_app.ui.perfil.NotificacionesState
import com.petly_app.data.remote.MensajeriaApi
import com.petly_app.data.repository.HistoriasAdopcionRepository
import com.petly_app.ui.mensajes.MensajesScreen
import com.petly_app.ui.common.PetlyPattern
import com.petly_app.ui.common.petlyPattern

enum class PetlyTab { INICIO, CATALOGO, NOVEDADES, MENSAJES, PERFIL }

@Composable
fun MainAppScreen(
    selectedTab: PetlyTab,
    onSelectTab: (PetlyTab) -> Unit,
    snackbarHostState: SnackbarHostState,
    catalogoState: CatalogoUiState,
    perfilState: PerfilUiState,
    disponibilidadState: DisponibilidadUiState = DisponibilidadUiState(),
    isPreview: Boolean,
    onEditFilters: (CatalogoFilters) -> Unit,
    onApplyFilters: () -> Unit,
    onClearFilters: () -> Unit,
    onChangePage: (Int) -> Unit,
    onRetryCatalog: () -> Unit,
    onDetailPet: (Long) -> Unit,
    onEditPerfil: (PerfilDraft) -> Unit,
    onPerfilExamplesChange: (Boolean) -> Unit,
    onSavePerfil: (Boolean) -> Unit,
    onLoadPerfil: () -> Unit,
    onRefreshProfile: () -> Unit = {},
    onAddFranja: (String, String, String, String) -> Unit = { _, _, _, _ -> },
    onRemoveFranja: (Long) -> Unit = {},
    onSaveDisponibilidad: () -> Unit = {},
    onShareAutorizaciones: (() -> Unit)?,
    onOpenKyc: () -> Unit,
    onExit: () -> Unit,
    chatState: ChatUiState = ChatUiState(),
    onOpenChat: (Boolean) -> Unit = {},
    onEditChat: (String) -> Unit = {},
    onSendChat: () -> Unit = {},
    onRetryChat: () -> Unit = {},
    onEditFailedChat: () -> Unit = {},
    onClearChat: () -> Unit = {},
    notificacionesState: NotificacionesState = NotificacionesState(),
    onOpenNotifications: () -> Unit = {},
    onOpenSeguimientos: () -> Unit = {},
    mensajeriaApi: MensajeriaApi? = null,
    unreadMessages: Int = 0,
    onMessagesRead: () -> Unit = {},
    contentResolver: android.content.ContentResolver? = null,
    solicitudesChat: List<Triple<Long, Long, String>> = emptyList(),
    onOpenAgendaVacunas: ((Long) -> Unit)? = null,
    historiasRepository: HistoriasAdopcionRepository? = null,
    reportReminders: @Composable () -> Unit = {}
) {
    ChatPanel(chatState, onOpenChat, onEditChat, onSendChat, onRetryChat, onEditFailedChat, onClearChat)
    Scaffold(
        snackbarHost = { SnackbarHost(snackbarHostState) },
        floatingActionButton = { if (!isPreview && !chatState.open) ChatButton { onOpenChat(true) } },
        bottomBar = {
            PetlyBottomNavigationBar(
                selectedTab = selectedTab,
                unreadNotifications = notificacionesState.noLeidas,
                unreadMessages = unreadMessages,
                onSelectTab = onSelectTab
            )
        },
        containerColor = ScreenMintBackground
    ) { innerPadding ->
        val sectionAlpha = remember { Animatable(1f) }
        LaunchedEffect(selectedTab) {
            sectionAlpha.snapTo(0.82f)
            sectionAlpha.animateTo(1f, tween(220))
        }
        Box(Modifier.padding(innerPadding).graphicsLayer { alpha = sectionAlpha.value }) {
            when (selectedTab) {
                PetlyTab.INICIO -> {
                    HomeScreen(
                        onNavigateCatalog = { especie ->
                            if (especie != null) {
                                onEditFilters(catalogoState.filters.copy(especie = especie))
                                onApplyFilters()
                            }
                            onSelectTab(PetlyTab.CATALOGO)
                        },
                        onNavigateProfile = { onSelectTab(PetlyTab.PERFIL) },
                        onNavigateDetail = onDetailPet,
                        notificationsCount = notificacionesState.noLeidas,
                        onOpenNotifications = { onSelectTab(PetlyTab.NOVEDADES) },
                        onNavigateEvents = { onSelectTab(PetlyTab.NOVEDADES) },
                        catalogFilters = catalogoState.filters,
                        catalogOptions = catalogoState.options,
                        onEditCatalogFilters = onEditFilters,
                        onApplyCatalogFilters = onApplyFilters,
                        onClearCatalogFilters = onClearFilters,
                        catalogItems = catalogoState.items,
                        appliedCatalogFilters = catalogoState.appliedFilters,
                        catalogTotal = catalogoState.total,
                        catalogLoading = catalogoState.loading,
                    )
                }
                PetlyTab.CATALOGO -> {
                    CatalogoScreen(
                        state = catalogoState,
                        preview = isPreview,
                        onEdit = onEditFilters,
                        onApply = onApplyFilters,
                        onClear = onClearFilters,
                        onPage = onChangePage,
                        onRetry = onRetryCatalog,
                        onDetail = onDetailPet,
                        onProfile = { onSelectTab(PetlyTab.PERFIL) },
                        onExit = onExit
                    )
                }
                PetlyTab.NOVEDADES -> {
                    NovedadesScreen(onOpenNotifications, notificacionesState.noLeidas)
                }
                PetlyTab.MENSAJES -> {
                    if (mensajeriaApi != null && contentResolver != null) {
                        MensajesScreen(mensajeriaApi, contentResolver, solicitudesChat, onMessagesRead)
                    } else {
                        Box(Modifier.fillMaxSize().petlyPattern(PetlyPattern.Screen)) {
                            Text("Inicia sesión para ver tus conversaciones.")
                        }
                    }
                }
                PetlyTab.PERFIL -> {
                    CuestionarioScreen(
                        state = perfilState,
                        onRefreshProfile = onRefreshProfile,
                        disponibilidadState = disponibilidadState,
                        preview = isPreview,
                        onEdit = onEditPerfil,
                        onExamplesChange = onPerfilExamplesChange,
                        onSave = onSavePerfil,
                        onRetry = onLoadPerfil,
                        onBack = { onSelectTab(PetlyTab.INICIO) },
                        onShare = onShareAutorizaciones,
                        onOpenKyc = onOpenKyc,
                        onOpenNotifications = onOpenNotifications,
                        onOpenSeguimientos = onOpenSeguimientos,
                        onOpenAgendaVacunas = onOpenAgendaVacunas,
                        historiasRepository = historiasRepository,
                        reportReminders = reportReminders,
                        onDetailPet = onDetailPet,
                        onAddFranja = onAddFranja,
                        onRemoveFranja = onRemoveFranja,
                        onSaveDisponibilidad = onSaveDisponibilidad,
                        onExit = onExit
                    )
                }
            }
        }
    }
}
