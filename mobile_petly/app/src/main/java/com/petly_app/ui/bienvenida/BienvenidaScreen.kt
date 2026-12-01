package com.petly_app.ui.bienvenida

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import com.petly_app.R
import com.petly_app.data.remote.MascotaDestacada
import com.petly_app.ui.auth.AccessIcons
import com.petly_app.ui.catalogo.MascotaPhoto
import com.petly_app.ui.screen.HomeIcons
import com.petly_app.ui.theme.Petly_appTheme
import kotlinx.coroutines.launch
import kotlin.math.absoluteValue

@Composable
fun BienvenidaScreen(
    estado: BienvenidaEstado,
    onAdoptar: (Long) -> Unit,
    onAcceso: () -> Unit,
    onReintentar: () -> Unit
) {
    // La ilustración menta mantiene la paleta clara de acceso.
    Petly_appTheme(darkTheme = false) {
        ContenidoBienvenida(estado, onAdoptar, onAcceso, onReintentar)
    }
}

@Composable
private fun ContenidoBienvenida(
    estado: BienvenidaEstado,
    onAdoptar: (Long) -> Unit,
    onAcceso: () -> Unit,
    onReintentar: () -> Unit,
    fotosPreview: Map<Long, Int> = emptyMap(),
    paginaInicial: Int = 0
) {
    Box(
        Modifier
            .fillMaxSize()
            .fondoBienvenida()
            .safeDrawingPadding(),
        contentAlignment = Alignment.TopCenter
    ) {
        Column(
            Modifier
                .widthIn(max = 560.dp)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(top = 10.dp, bottom = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 20.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    Modifier.weight(1f),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(AccessIcons.Paw, null, Modifier.size(28.dp), tint = MaterialTheme.colorScheme.primary)
                    Text(
                        "Petly",
                        style = MaterialTheme.typography.displayMedium,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
                TextButton(onClick = onAcceso, modifier = Modifier.heightIn(min = 48.dp)) {
                    Text("Iniciar sesión")
                }
            }
            Spacer(Modifier.height(22.dp))
            IntroduccionBienvenida()
            Spacer(Modifier.height(24.dp))
            when (estado) {
                BienvenidaEstado.Cargando -> MensajeCatalogo("Cargando mascotas…", cargando = true)
                BienvenidaEstado.Error -> MensajeCatalogo(
                    "No pudimos cargar las mascotas en este momento.",
                    onReintentar = onReintentar
                )
                is BienvenidaEstado.Catalogo -> {
                    if (estado.mascotas.isEmpty()) {
                        MensajeCatalogo("Por ahora no hay mascotas disponibles para adopción.")
                    } else {
                        CarruselBienvenida(estado.mascotas, onAdoptar, fotosPreview, paginaInicial)
                    }
                }
            }
        }
    }
}

@Composable
private fun IntroduccionBienvenida() {
    val colores = MaterialTheme.colorScheme
    BoxWithConstraints(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        val mostrarAcentos = maxWidth >= 320.dp && LocalDensity.current.fontScale <= 1.2f
        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
            Text(
                "Tu próximo mejor amigo te espera",
                Modifier
                    .padding(horizontal = if (mostrarAcentos) 26.dp else 4.dp)
                    .semantics { heading() },
                style = MaterialTheme.typography.displayLarge,
                color = colores.primary,
                textAlign = TextAlign.Center
            )
            if (mostrarAcentos) {
                AcentoTitulo(Modifier.align(Alignment.CenterStart))
                AcentoTitulo(Modifier.align(Alignment.CenterEnd).graphicsLayer { scaleX = -1f })
            }
        }
    }
    Spacer(Modifier.height(12.dp))
    Text(
        "Conoce historias reales y conecta con un albergue.",
        Modifier.widthIn(max = 330.dp).padding(horizontal = 26.dp),
        style = MaterialTheme.typography.bodyLarge,
        color = colores.onBackground,
        textAlign = TextAlign.Center
    )
}

@Composable
private fun AcentoTitulo(modifier: Modifier) {
    val naranja = MaterialTheme.colorScheme.tertiaryContainer
    Canvas(modifier.size(width = 20.dp, height = 29.dp)) {
        val w = size.width
        val h = size.height
        drawLine(naranja, Offset(w * 0.30f, 2.dp.toPx()), Offset(w, h * 0.30f), 2.5.dp.toPx(), StrokeCap.Round)
        drawLine(naranja, Offset(0f, h * 0.50f), Offset(w * 0.92f, h * 0.54f), 2.5.dp.toPx(), StrokeCap.Round)
        drawLine(naranja, Offset(w * 0.22f, h - 2.dp.toPx()), Offset(w, h * 0.72f), 2.5.dp.toPx(), StrokeCap.Round)
    }
}

@Composable
private fun MensajeCatalogo(mensaje: String, cargando: Boolean = false, onReintentar: (() -> Unit)? = null) {
    Surface(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp),
        shape = RoundedCornerShape(28.dp),
        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.88f)
    ) {
        Column(
            Modifier.padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            if (cargando) CircularProgressIndicator(Modifier.size(28.dp).clearAndSetSemantics {})
            Text(
                mensaje,
                Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                color = MaterialTheme.colorScheme.onSurface,
                textAlign = TextAlign.Center
            )
            if (onReintentar != null) OutlinedButton(onClick = onReintentar) { Text("Reintentar") }
        }
    }
}

@Composable
private fun CarruselBienvenida(
    mascotas: List<MascotaDestacada>,
    onAdoptar: (Long) -> Unit,
    fotosPreview: Map<Long, Int>,
    paginaInicial: Int
) {
    // Una copia en cada extremo conserva las vistas vecinas al recorrer el carrusel.
    val circular = mascotas.size > 2
    val paginas = if (circular) listOf(mascotas.last()) + mascotas + mascotas.first() else mascotas
    val primeraPagina = if (circular) 1 else 0
    val ultimaPagina = primeraPagina + mascotas.lastIndex
    val pager = rememberPagerState(initialPage = paginaInicial + primeraPagina) { paginas.size }
    val alcance = rememberCoroutineScope()
    val paginaActual = pager.settledPage.coerceIn(paginas.indices)
    val indiceActivo = (paginaActual - primeraPagina + mascotas.size) % mascotas.size
    val varias = mascotas.size > 1
    val paginaEstable = paginaActual in primeraPagina..ultimaPagina
    LaunchedEffect(paginaActual, circular) {
        if (circular && !paginaEstable) {
            pager.scrollToPage(indiceActivo + primeraPagina)
        }
    }

    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val mostrarVecinas = varias && maxWidth >= 340.dp && LocalDensity.current.fontScale <= 1.3f
        val margen = if (mostrarVecinas) maxWidth * 0.17f else 24.dp
        val anchoTarjeta = maxWidth - margen * 2
        HorizontalPager(
            state = pager,
            contentPadding = PaddingValues(horizontal = margen, vertical = 8.dp),
            pageSpacing = if (mostrarVecinas) (-18).dp else 16.dp,
            beyondViewportPageCount = if (mostrarVecinas) 1 else 0,
            userScrollEnabled = varias,
            key = {
                when {
                    it < primeraPagina -> "anterior"
                    it > ultimaPagina -> "siguiente"
                    else -> paginas[it].id.toString()
                }
            },
            verticalAlignment = Alignment.CenterVertically
        ) { indice ->
            val distancia = (indice - pager.currentPage - pager.currentPageOffsetFraction).coerceIn(-1f, 1f)
            val profundidad = distancia.absoluteValue
            val mascota = paginas[indice]
            TarjetaBienvenida(
                mascota,
                anchoTarjeta,
                fotosPreview[mascota.id],
                opacidadTexto = if (mostrarVecinas) (1f - 2f * profundidad).coerceAtLeast(0f) else 1f,
                Modifier
                    .zIndex(1f - profundidad)
                    .graphicsLayer {
                        if (mostrarVecinas) {
                            scaleX = 1f - 0.12f * profundidad
                            scaleY = 1f - 0.19f * profundidad
                            rotationZ = 8f * distancia
                        }
                    }
                    .then(if (indice == paginaActual) Modifier else Modifier.semantics { hideFromAccessibility() })
            )
        }
    }

    Spacer(Modifier.height(8.dp))
    val posicion = "Mascota ${indiceActivo + 1} de ${mascotas.size}"
    Row(
        modifier = Modifier.heightIn(min = 48.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        if (varias) {
            FlechaCarrusel(anterior = true, habilitada = paginaEstable && (circular || paginaActual > 0)) {
                alcance.launch { pager.animateScrollToPage(paginaActual - 1) }
            }
        }
        Row(
            Modifier.semantics {
                contentDescription = posicion
                liveRegion = LiveRegionMode.Polite
            },
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            mascotas.indices.forEach { indice ->
                Box(
                    Modifier.size(7.dp).background(
                        if (indice == indiceActivo) MaterialTheme.colorScheme.primary
                        else MaterialTheme.colorScheme.primary.copy(alpha = 0.38f),
                        CircleShape
                    )
                )
            }
        }
        if (varias) {
            FlechaCarrusel(anterior = false, habilitada = paginaEstable && (circular || paginaActual < ultimaPagina)) {
                alcance.launch { pager.animateScrollToPage(paginaActual + 1) }
            }
        }
    }
    Spacer(Modifier.height(12.dp))
    Button(
        onClick = { onAdoptar(mascotas[indiceActivo].id) },
        enabled = !pager.isScrollInProgress,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp).heightIn(min = 52.dp),
        shape = CircleShape
    ) {
        Text("Adoptar", style = MaterialTheme.typography.headlineSmall)
    }
}

@Composable
private fun FlechaCarrusel(anterior: Boolean, habilitada: Boolean, onClick: () -> Unit) {
    val colores = MaterialTheme.colorScheme
    FilledIconButton(
        onClick = onClick,
        enabled = habilitada,
        modifier = Modifier.size(48.dp),
        colors = IconButtonDefaults.filledIconButtonColors(
            containerColor = colores.surface,
            contentColor = colores.primary,
            disabledContainerColor = colores.surface.copy(alpha = 0.65f),
            disabledContentColor = colores.primary.copy(alpha = 0.38f)
        )
    ) {
        Icon(
            HomeIcons.ChevronRight,
            if (anterior) "Mascota anterior" else "Mascota siguiente",
            Modifier.graphicsLayer { if (anterior) scaleX = -1f }
        )
    }
}

@Composable
private fun TarjetaBienvenida(
    mascota: MascotaDestacada,
    anchoTarjeta: Dp,
    fotoPreview: Int?,
    opacidadTexto: Float,
    modifier: Modifier
) {
    val forma = RoundedCornerShape(26.dp)
    val colores = MaterialTheme.colorScheme
    val verdeSombra = colores.onBackground
    Box(
        modifier
            .fillMaxWidth()
            .heightIn(min = anchoTarjeta * 1.38f)
            .shadow(7.dp, forma)
            .clip(forma)
            .background(verdeSombra)
            .border(2.dp, colores.surface, forma)
    ) {
        if (fotoPreview != null) {
            Image(
                painterResource(fotoPreview),
                "Fotografía de ${mascota.nombre}",
                Modifier.matchParentSize(),
                contentScale = ContentScale.Crop
            )
        } else {
            MascotaPhoto(
                mascota.fotografiaUrl,
                mascota.nombre,
                Modifier.matchParentSize(),
                contentScale = ContentScale.Crop,
                feedbackAlignment = Alignment.TopCenter
            )
        }
        Column(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth()
                .padding(top = anchoTarjeta * 0.52f)
                .graphicsLayer { alpha = opacidadTexto }
                .background(
                    Brush.verticalGradient(0f to Color.Transparent, 0.24f to verdeSombra, 1f to verdeSombra)
                )
                .padding(start = 20.dp, end = 20.dp, top = 40.dp, bottom = 20.dp)
        ) {
            Text(mascota.nombre, color = Color.White, style = MaterialTheme.typography.displayMedium)
            Text(formatoEdad(mascota.edadMeses), color = Color.White, style = MaterialTheme.typography.titleLarge)
            Row(
                Modifier.fillMaxWidth().padding(vertical = 5.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                HorizontalDivider(Modifier.weight(1f), color = Color.White.copy(alpha = 0.8f))
                Icon(HomeIcons.HeartFilled, null, Modifier.size(18.dp), tint = colores.tertiaryContainer)
                HorizontalDivider(Modifier.weight(1f), color = Color.White.copy(alpha = 0.8f))
            }
            Text(
                mascota.descripcion?.trim().orEmpty().ifEmpty { "Descripción no disponible." },
                color = Color.White,
                style = MaterialTheme.typography.bodyMedium,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

private fun formatoEdad(edadMeses: Int?): String {
    if (edadMeses == null || edadMeses < 0) return "Edad no disponible"
    val anos = edadMeses / 12
    val meses = edadMeses % 12
    return buildList {
        if (anos > 0) add(if (anos == 1) "1 año" else "$anos años")
        if (meses > 0 || anos == 0) add(if (meses == 1) "1 mes" else "$meses meses")
    }.joinToString(" y ")
}

@Composable
private fun Modifier.fondoBienvenida(): Modifier {
    val colores = MaterialTheme.colorScheme
    return drawWithCache {
        val w = size.width
        val h = size.height
        val onda = Path().apply {
            moveTo(0f, h * 0.30f)
            cubicTo(w * 0.29f, h * 0.36f, w * 0.39f, h * 0.46f, w * 0.77f, h * 0.38f)
            quadraticTo(w * 0.94f, h * 0.34f, w, h * 0.34f)
            lineTo(w, h * 0.78f)
            cubicTo(w * 0.65f, h * 0.96f, w * 0.43f, h * 0.92f, 0f, h * 0.79f)
            close()
        }
        val inferior = Path().apply {
            moveTo(0f, h * 0.79f)
            cubicTo(w * 0.30f, h * 0.85f, w * 0.50f, h * 0.99f, w, h * 0.90f)
            lineTo(w, h)
            lineTo(0f, h)
            close()
        }
        val degradado = Brush.verticalGradient(
            listOf(colores.background, colores.secondaryContainer.copy(alpha = 0.58f), colores.background)
        )
        onDrawBehind {
            drawRect(degradado)
            drawPath(onda, colores.secondaryContainer.copy(alpha = 0.53f))
            drawPath(inferior, colores.secondaryContainer.copy(alpha = 0.41f))
        }
    }.then(huellasBienvenida())
}

@Composable
private fun Modifier.huellasBienvenida(): Modifier {
    val huella = rememberVectorPainter(AccessIcons.Paw)
    val verde = MaterialTheme.colorScheme.primary
    return drawWithCache {
        val ancho = size.width
        val alto = size.height
        val lado = 25.dp.toPx()
        val ubicaciones = listOf(
            Triple(0.02f, 0.12f, -22f), Triple(0.91f, 0.07f, 22f),
            Triple(0.91f, 0.30f, 26f), Triple(0.03f, 0.33f, -19f),
            Triple(0.06f, 0.88f, -28f), Triple(0.88f, 0.90f, 18f)
        )
        onDrawBehind {
            ubicaciones.forEach { (x, y, angulo) ->
                translate(ancho * x, alto * y) {
                    rotate(angulo, Offset(lado / 2, lado / 2)) {
                        with(huella) {
                            draw(
                                size = Size(lado, lado),
                                alpha = 0.10f,
                                colorFilter = ColorFilter.tint(verde)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Preview(showBackground = true, widthDp = 393, heightDp = 820)
@Preview(name = "Fuente ampliada", showBackground = true, widthDp = 360, heightDp = 700, fontScale = 1.6f)
@Composable
private fun BienvenidaPreview() {
    Petly_appTheme(darkTheme = false) {
        val mascotas = listOf(
            MascotaDestacada(2, "Luna", 8, "Le encanta jugar y salir a pasear.", null),
            MascotaDestacada(1, "Domi", 17, "Este gatito busca un hogar donde recibir cuidado, atención y compañía.", null),
            MascotaDestacada(3, "Toby", 30, "Disfruta de la compañía y los paseos tranquilos.", null)
        )
        ContenidoBienvenida(
            BienvenidaEstado.Catalogo(mascotas), {}, {}, {},
            fotosPreview = mapOf(
                1L to R.drawable.adoptante_gatito_banner,
                2L to R.drawable.adoptante_especie_perros,
                3L to R.drawable.adoptante_perrito_saludo
            ),
            paginaInicial = 1
        )
    }
}
