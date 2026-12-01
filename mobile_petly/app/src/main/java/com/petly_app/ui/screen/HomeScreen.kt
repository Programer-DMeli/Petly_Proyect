package com.petly_app.ui.screen

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import com.petly_app.R
import com.petly_app.data.model.CatalogoFilters
import com.petly_app.data.model.CatalogoOptions
import com.petly_app.data.repository.FavoritosManager
import com.petly_app.ui.auth.AccessIcons
import com.petly_app.ui.catalogo.FavoritosDialog

val ScreenMintBackground = Color(0xFFEAFAF1)
val PetlyDarkGreen = Color(0xFF13614B)
val PetlyTextDark = Color(0xFF0F3A2E)
val MintAccentPill = Color(0xFF8DE2BA)
val WarmButtonGold = Color(0xFFF7BD61)

private val HomeCream = Color(0xFFFFFCF5)
private val HomeGreen = Color(0xFF166653)
private val HomeDeepGreen = Color(0xFF104A3D)
private val HomeMint = Color(0xFFC9EEDF)
private val HomePaleMint = Color(0xFFE3FAF1)
private val HomeOrange = Color(0xFFAD4E12)
private val HomeInk = Color(0xFF174C3D)

@Composable
fun HomeScreen(
    onNavigateCatalog: (String?) -> Unit = {},
    onNavigateProfile: () -> Unit = {},
    onNavigateDetail: (Long) -> Unit = {},
    notificationsCount: Int = 0,
    onOpenNotifications: () -> Unit = {},
    onNavigateEvents: () -> Unit = onOpenNotifications,
    catalogFilters: CatalogoFilters = CatalogoFilters(),
    catalogOptions: CatalogoOptions? = null,
    onEditCatalogFilters: (CatalogoFilters) -> Unit = {},
    onApplyCatalogFilters: () -> Unit = {},
    onClearCatalogFilters: () -> Unit = {},
) {
    val favorites by FavoritosManager.favorites.collectAsStateWithLifecycle()
    val favoritesScope = rememberCoroutineScope()
    var showFavoritesDialog by remember { mutableStateOf(false) }
    var showMenuDialog by remember { mutableStateOf(false) }
    var showAdoptionGuide by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier.fillMaxSize().background(HomeCream),
    ) {
        Surface(color = Color.White, tonalElevation = 1.dp) {
            HomeHeaderBar(
                notificationsCount = notificationsCount,
                onOpenMenu = { showMenuDialog = true },
                onOpenNotifications = onOpenNotifications,
                onNavigateProfile = onNavigateProfile,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
            )
        }

        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 96.dp),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
        AdoptionWebHero(onExplore = { onNavigateCatalog(null) })

        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            HomeResourceCard(
                icon = HomeIcons.HomeOutlined,
                lead = "Conoce la",
                emphasis = "adopción responsable",
                onClick = { showAdoptionGuide = true },
            )
            HomeResourceCard(
                icon = HomeIcons.CompanionHeart,
                lead = "Encuentra tu",
                emphasis = "compatibilidad ideal",
                onClick = onNavigateProfile,
            )
            HomeResourceCard(
                icon = HomeIcons.Calendar,
                lead = "Participa en",
                emphasis = "próximos eventos",
                onClick = onNavigateEvents,
            )
        }

        HomeWaveTitle()

        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(
                text = "Dale una segunda oportunidad",
                color = HomeDeepGreen,
                fontSize = 21.sp,
                fontWeight = FontWeight.Bold,
            )
            SpeciesPromoCard(
                image = R.drawable.adoptante_especie_gatos,
                description = "Gatito buscando una segunda oportunidad",
                onClick = { onNavigateCatalog("Gato") },
            )
            SpeciesPromoCard(
                image = R.drawable.adoptante_especie_perros,
                description = "Perro buscando una segunda oportunidad",
                onClick = { onNavigateCatalog("Perro") },
            )
        }

        HomeFilterPanel(
            filters = catalogFilters,
            options = catalogOptions,
            onEdit = onEditCatalogFilters,
            onSearch = {
                onApplyCatalogFilters()
                onNavigateCatalog(null)
            },
            onClear = onClearCatalogFilters,
        )
        Spacer(Modifier.height(8.dp))
        }
    }

    if (showFavoritesDialog) {
        FavoritosDialog(
            favorites = favorites,
            onDismiss = { showFavoritesDialog = false },
            onRemoveFavorite = { FavoritosManager.removeFavorite(it) },
            onDetailPet = onNavigateDetail,
        )
    }

    if (showMenuDialog) {
        AlertDialog(
            onDismissRequest = { showMenuDialog = false },
            title = { Text("Menú de Petly", color = HomeDeepGreen, fontWeight = FontWeight.Bold) },
            text = {
                Column {
                    TextButton(onClick = { showMenuDialog = false; onNavigateCatalog(null) }) { Text("Explorar mascotas") }
                    TextButton(onClick = { showMenuDialog = false; onOpenNotifications() }) { Text("Novedades") }
                    TextButton(onClick = { showMenuDialog = false; onNavigateProfile() }) { Text("Mi perfil") }
                    TextButton(onClick = {
                        showMenuDialog = false
                        showFavoritesDialog = true
                        favoritesScope.launch { FavoritosManager.cargar() }
                    }) { Text("Favoritos (${favorites.size})") }
                }
            },
            confirmButton = { TextButton(onClick = { showMenuDialog = false }) { Text("Cerrar") } },
            containerColor = HomeCream,
        )
    }

    if (showAdoptionGuide) {
        AlertDialog(
            onDismissRequest = { showAdoptionGuide = false },
            title = { Text("Adopción responsable", color = HomeDeepGreen, fontWeight = FontWeight.Bold) },
            text = {
                Text(
                    "Conoce su historia, piensa en el tiempo y cuidados que necesita, y conversa con el albergue antes de tomar una decisión.",
                    color = HomeInk,
                )
            },
            confirmButton = { TextButton(onClick = { showAdoptionGuide = false }) { Text("Entendido") } },
            containerColor = HomeCream,
        )
    }
}

@Composable
private fun HomeHeaderBar(
    notificationsCount: Int,
    onOpenMenu: () -> Unit,
    onOpenNotifications: () -> Unit,
    onNavigateProfile: () -> Unit,
    modifier: Modifier = Modifier,
) {
    BoxWithConstraints(modifier = modifier) {
        val compact = maxWidth < 365.dp
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(if (compact) 4.dp else 7.dp),
        ) {
        Row(
            modifier = Modifier.weight(1f),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            Icon(AccessIcons.Paw, contentDescription = null, tint = HomeGreen, modifier = Modifier.size(if (compact) 28.dp else 34.dp))
            Text("Petly", color = HomeDeepGreen, fontSize = if (compact) 24.sp else 29.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.7).sp, maxLines = 1)
        }
        OutlinedButton(
            onClick = onOpenMenu,
            shape = RoundedCornerShape(15.dp),
            contentPadding = PaddingValues(horizontal = if (compact) 8.dp else 13.dp, vertical = 8.dp),
            border = BorderStroke(1.dp, Color(0xFF9AC8B5)),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = HomeDeepGreen),
        ) {
            Text("☰  Menú", fontWeight = FontWeight.Medium, fontSize = if (compact) 12.sp else 14.sp, maxLines = 1)
        }
        BadgedBox(badge = {
            if (notificationsCount > 0) Badge(containerColor = HomeMint, contentColor = HomeDeepGreen) { Text(notificationsCount.coerceAtMost(99).toString()) }
        }) {
            Surface(
                onClick = onOpenNotifications,
                shape = RoundedCornerShape(14.dp),
                color = Color.White,
                border = BorderStroke(1.dp, Color(0xFFD8E5DE)),
                modifier = Modifier.size(if (compact) 44.dp else 54.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(HomeIcons.Bell, contentDescription = "Notificaciones", tint = HomeGreen, modifier = Modifier.size(if (compact) 22.dp else 25.dp))
                }
            }
        }
        Surface(
            onClick = onNavigateProfile,
            shape = CircleShape,
            color = HomeMint,
            modifier = Modifier.size(if (compact) 40.dp else 48.dp),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Text("M", color = HomeGreen, fontSize = if (compact) 18.sp else 21.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        }
    }
}

@Composable
private fun AdoptionWebHero(onExplore: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(
                Brush.horizontalGradient(
                    listOf(Color(0xFFE8F8F0), Color(0xFFFFFCF5), Color(0xFFFFFCF5), Color(0xFFE8F8F0)),
                ),
            )
            .padding(start = 18.dp, end = 18.dp, top = 19.dp, bottom = 0.dp),
        horizontalAlignment = Alignment.Start,
    ) {
        Surface(shape = CircleShape, color = HomeMint) {
            Row(
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                Text("✦", color = Color(0xFFDB7A24), fontSize = 17.sp)
                Text("Encuentros que cambian vidas", color = HomeGreen, fontSize = 13.sp, fontWeight = FontWeight.Medium)
            }
        }
        Spacer(Modifier.height(15.dp))
        Text(
            "Un hogar cambia\nsu mundo.",
            color = HomeGreen,
            fontSize = 30.sp,
            lineHeight = 34.sp,
            fontWeight = FontWeight.ExtraBold,
            letterSpacing = (-0.9).sp,
            modifier = Modifier.fillMaxWidth(),
        )
        Text(
            "Y también el tuyo.",
            color = HomeOrange,
            fontSize = 30.sp,
            lineHeight = 34.sp,
            fontWeight = FontWeight.ExtraBold,
            letterSpacing = (-0.9).sp,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(13.dp))
        Text(
            "Detrás de cada mirada hay una historia.\nDescubre a tu próximo compañero y\nconstruyan juntos un nuevo comienzo.",
            color = HomeInk,
            fontSize = 15.sp,
            lineHeight = 22.sp,
            modifier = Modifier.fillMaxWidth(),
        )
        Box(
            modifier = Modifier.fillMaxWidth().height(180.dp),
            contentAlignment = Alignment.BottomStart,
        ) {
            Box(modifier = Modifier.widthIn(max = 230.dp).fillMaxWidth().height(112.dp)) {
                Button(
                    onClick = onExplore,
                    modifier = Modifier.fillMaxWidth().align(Alignment.BottomStart).height(54.dp),
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(containerColor = HomeGreen, contentColor = Color.White),
                    contentPadding = PaddingValues(horizontal = 26.dp, vertical = 12.dp),
                ) {
                    Text("Explorar mascotas", fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.width(10.dp))
                    Icon(HomeIcons.ArrowRight, contentDescription = null, modifier = Modifier.size(19.dp))
                }
                Image(
                    painter = painterResource(R.drawable.adoptante_gatito_banner),
                    contentDescription = null,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.align(Alignment.BottomCenter).offset(y = (-45).dp).size(width = 140.dp, height = 114.dp),
                )
            }
        }
        Spacer(Modifier.height(12.dp))
        Box(
            modifier = Modifier.fillMaxWidth(),
            contentAlignment = Alignment.BottomCenter,
        ) {
            Image(
                painter = painterResource(R.drawable.adoptante_perrito_saludo),
                contentDescription = "Cachorro saludando, ilustración de la portada de Petly",
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxWidth().aspectRatio(1050f / 960f),
            )
        }
    }
}

@Composable
private fun HomeResourceCard(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    lead: String,
    emphasis: String,
    onClick: () -> Unit,
) {
    Surface(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().heightIn(min = 70.dp),
        shape = RoundedCornerShape(22.dp),
        color = Color.White,
        border = BorderStroke(1.dp, Color(0xFFE7ECE3)),
        shadowElevation = 1.dp,
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 15.dp, vertical = 11.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(13.dp),
        ) {
            Icon(icon, contentDescription = null, tint = HomeOrange, modifier = Modifier.size(29.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(lead, color = HomeInk, fontSize = 14.sp)
                Text(emphasis, color = HomeOrange, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            }
            Icon(HomeIcons.ArrowRight, contentDescription = null, tint = HomeGreen, modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
private fun HomeFilterPanel(
    filters: CatalogoFilters,
    options: CatalogoOptions?,
    onEdit: (CatalogoFilters) -> Unit,
    onSearch: () -> Unit,
    onClear: () -> Unit,
) {
    var expanded by remember { mutableStateOf(true) }
    val filterOptions = options ?: CatalogoOptions(
        especies = listOf("Perro", "Gato"),
        tamanos = listOf("Pequeño", "Mediano", "Grande"),
        temperamentos = listOf("Tranquilo", "Activo", "Sociable", "Por evaluar"),
    )

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(22.dp))
            .background(Color.White)
            .border(1.dp, Color(0xFFD5E6DE), RoundedCornerShape(22.dp))
            .padding(16.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().clickable { expanded = !expanded },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text("☷", color = HomeGreen, fontSize = 19.sp, fontWeight = FontWeight.Bold)
            Text("Filtrar mascotas", color = HomeDeepGreen, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.weight(1f))
            Text(if (expanded) "⌃" else "⌄", color = HomeDeepGreen, fontSize = 20.sp)
        }

        if (expanded) {
            HorizontalDivider(modifier = Modifier.padding(vertical = 14.dp), color = Color(0xFFD5E6DE))
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                HomeFilterTextField(
                    value = filters.search,
                    label = "Buscar mascota o albergue",
                    onValueChange = { onEdit(filters.copy(search = it)) },
                )
                HomeFilterDropdown(
                    label = "Especie",
                    options = filterOptions.especies,
                    selected = filters.especie,
                    onSelect = { onEdit(filters.copy(especie = it)) },
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    HomeFilterDropdown(
                        label = "Tamaño",
                        options = filterOptions.tamanos,
                        selected = filters.tamano,
                        onSelect = { onEdit(filters.copy(tamano = it)) },
                        modifier = Modifier.weight(1f),
                    )
                    HomeFilterDropdown(
                        label = "Temperamento",
                        options = filterOptions.temperamentos,
                        selected = filters.temperamento,
                        onSelect = { onEdit(filters.copy(temperamento = it)) },
                        modifier = Modifier.weight(1f),
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    HomeFilterTextField(
                        value = filters.edadMinimaMeses,
                        label = "Edad mínima (meses)",
                        keyboardType = KeyboardType.Number,
                        onValueChange = { onEdit(filters.copy(edadMinimaMeses = it.filter(Char::isDigit).take(3))) },
                        modifier = Modifier.weight(1f),
                    )
                    HomeFilterTextField(
                        value = filters.edadMaximaMeses,
                        label = "Edad máxima (meses)",
                        keyboardType = KeyboardType.Number,
                        onValueChange = { onEdit(filters.copy(edadMaximaMeses = it.filter(Char::isDigit).take(3))) },
                        modifier = Modifier.weight(1f),
                    )
                }
                filters.ageError()?.let { Text(it, color = MaterialTheme.colorScheme.error, fontSize = 12.sp) }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.End),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedButton(
                        onClick = onClear,
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, HomeGreen),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                    ) {
                        Text("Limpiar", color = HomeGreen, maxLines = 1)
                    }
                    Button(
                        onClick = onSearch,
                        enabled = filters.ageError() == null,
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = HomeGreen),
                        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 10.dp),
                    ) {
                        Text("Buscar", maxLines = 1)
                    }
                }
            }
        }
    }
}

@Composable
private fun HomeFilterTextField(
    value: String,
    label: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    keyboardType: KeyboardType = KeyboardType.Text,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label, fontSize = 12.sp, maxLines = 1) },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = keyboardType),
        shape = RoundedCornerShape(13.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedContainerColor = Color.White,
            unfocusedContainerColor = Color.White,
            focusedBorderColor = HomeGreen,
            unfocusedBorderColor = Color(0xFFD4E4DB),
            focusedLabelColor = HomeGreen,
            unfocusedLabelColor = Color(0xFF526C61),
        ),
        modifier = modifier.fillMaxWidth(),
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HomeFilterDropdown(
    label: String,
    options: List<String>,
    selected: String?,
    onSelect: (String?) -> Unit,
    modifier: Modifier = Modifier,
) {
    var expanded by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(
        expanded = expanded,
        onExpandedChange = { expanded = it },
        modifier = modifier,
    ) {
        OutlinedTextField(
            value = selected ?: "Todos",
            onValueChange = {},
            readOnly = true,
            singleLine = true,
            label = { Text(label, fontSize = 12.sp, maxLines = 1) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
            shape = RoundedCornerShape(13.dp),
            textStyle = LocalTextStyle.current.copy(fontSize = 14.sp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedContainerColor = Color.White,
                unfocusedContainerColor = Color.White,
                focusedBorderColor = HomeGreen,
                unfocusedBorderColor = Color(0xFFD4E4DB),
            ),
            modifier = Modifier.fillMaxWidth().menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable),
        )
        ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            (listOf<String?>(null) + options).forEach { option ->
                DropdownMenuItem(
                    text = { Text(option ?: "Todos") },
                    onClick = {
                        expanded = false
                        if (option != selected) onSelect(option)
                    },
                )
            }
        }
    }
}

@Composable
private fun HomeWaveTitle() {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(76.dp)
            .clip(RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp))
            .background(HomeMint),
        contentAlignment = Alignment.Center,
    ) {
        Text("Tus amigos te esperan", color = HomeGreen, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
    }
}

@Composable
private fun SpeciesPromoCard(image: Int, description: String, onClick: () -> Unit) {
    val artwork = painterResource(image)
    Surface(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(26.dp),
        color = Color.Transparent,
        border = BorderStroke(1.dp, Color(0xFFE0E9E1)),
    ) {
        Image(
            painter = artwork,
            contentDescription = description,
            contentScale = ContentScale.FillBounds,
            modifier = Modifier.fillMaxWidth().aspectRatio(1.17f),
        )
    }
}

@Preview(showBackground = true)
@Composable
private fun HomeScreenPreview() {
    HomeScreen()
}
