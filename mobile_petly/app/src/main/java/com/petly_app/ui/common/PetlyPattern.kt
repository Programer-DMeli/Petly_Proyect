package com.petly_app.ui.common

import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Matrix
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

internal enum class PetlyPattern(
    val tileWidth: Dp,
    val printSize: Dp,
    val greenOpacity: Float,
    private val lightBackground: Color,
) {
    Navigation(102.dp, 17.dp, 0.22f, Color(0xFFEEF7ED)),
    Screen(148.dp, 27.dp, 0.19f, Color(0xFFEAF6EA)),
    Conversation(178.dp, 25.dp, 0.16f, Color(0xFFE8F5EB)),
    Card(116.dp, 20.dp, 0.18f, Color(0xFFE3F2E6));

    @Composable
    fun backgroundColor(): Color {
        val darkTheme = MaterialTheme.colorScheme.surface.luminance() < 0.5f
        return if (darkTheme && this != Navigation) Color(0xFF192A20) else lightBackground
    }
}

private data class Print(
    val x: Float,
    val y: Float,
    val scale: Float,
    val rotation: Float,
    val isWhite: Boolean = false,
    val isHeart: Boolean = false,
)

private val prints = listOf(
    Print(0.12f, 0.19f, 0.95f, -24f),
    Print(0.45f, 0.11f, 0.81f, 20f, isWhite = true),
    Print(0.69f, 0.27f, 0.43f, -16f, isHeart = true),
    Print(0.92f, 0.15f, 1f, 32f),
    Print(0.27f, 0.53f, 0.44f, 18f, isWhite = true, isHeart = true),
    Print(0.56f, 0.61f, 1.08f, -35f),
    Print(0.85f, 0.68f, 0.74f, 13f, isWhite = true),
    Print(0.09f, 0.85f, 0.76f, 27f, isWhite = true),
    Print(0.36f, 0.89f, 0.50f, -13f, isHeart = true),
)

/** Draws behind the content, without changing layout, touch targets or accessibility. */
@Composable
internal fun Modifier.petlyPattern(pattern: PetlyPattern): Modifier {
    val background = pattern.backgroundColor()
    val darkBackground = background.luminance() < 0.5f
    val green = (if (darkBackground) Color(0xFF9BBF82) else Color(0xFF548B3D))
        .copy(alpha = pattern.greenOpacity)
    val white = Color.White.copy(alpha = if (darkBackground) 0.13f else 0.86f)
    return drawWithCache {
        val paw = Path().apply {
            addOval(Rect(-11f, -5.5f, -5.5f, 1.7f))
            addOval(Rect(-6.4f, -10.5f, -0.9f, -2.8f))
            addOval(Rect(0.4f, -10.7f, 6.1f, -2.9f))
            addOval(Rect(6.1f, -6.2f, 11.4f, 1.1f))
            moveTo(-7.8f, 4.5f)
            cubicTo(-5.9f, 2.5f, -4.7f, -1.4f, -0.8f, -1.5f)
            cubicTo(3.1f, -1.8f, 4.9f, 1.9f, 7.2f, 4.1f)
            cubicTo(11f, 7.8f, 8.4f, 12.1f, 4.2f, 11.2f)
            cubicTo(1.5f, 10.6f, -0.3f, 9.3f, -4f, 11.2f)
            cubicTo(-8.6f, 13f, -11f, 8.2f, -7.8f, 4.5f)
            close()
        }
        val heart = Path().apply {
            moveTo(0f, 10f)
            cubicTo(-3.9f, 6.7f, -10.5f, 2.6f, -10.5f, -3.1f)
            cubicTo(-10.5f, -9.6f, -3.5f, -10.6f, 0f, -5.5f)
            cubicTo(3.5f, -10.6f, 10.5f, -9.6f, 10.5f, -3.1f)
            cubicTo(10.5f, 2.6f, 3.9f, 6.7f, 0f, 10f)
            close()
        }
        val tileWidth = pattern.tileWidth.toPx()
        val tileHeight = tileWidth * 0.86f
        val printSize = pattern.printSize.toPx() / 24f
        val columns = (size.width / tileWidth).toInt() + 1
        val rows = (size.height / tileHeight).toInt() + 1

        val greenPrints = Path()
        val whitePrints = Path()
        prints.forEach { print ->
            val scale = printSize * print.scale
            val placement = Matrix().apply {
                rotateZ(print.rotation)
                scale(scale, scale)
            }
            val motif = Path().apply {
                addPath(if (print.isHeart) heart else paw)
                transform(placement)
            }
            val layer = if (print.isWhite) whitePrints else greenPrints
            repeat(rows) { row ->
                val stagger = if (row % 2 == 0) 0f else tileWidth * 0.38f
                for (column in -1 until columns) {
                    val x = (column + print.x) * tileWidth + stagger
                    val y = (row + print.y) * tileHeight
                    layer.addPath(motif, Offset(x, y))
                }
            }
        }

        onDrawBehind {
            drawRect(background)
            clipRect {
                drawPath(greenPrints, green)
                drawPath(whitePrints, white)
            }
        }
    }
}
