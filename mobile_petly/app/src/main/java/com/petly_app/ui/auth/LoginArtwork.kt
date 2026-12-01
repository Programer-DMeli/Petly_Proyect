package com.petly_app.ui.auth

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.unit.dp
import com.petly_app.ui.theme.Secondary

private val WelcomeDecor = Color(0xFF549B78)
private val WelcomeDecorTint = ColorFilter.tint(WelcomeDecor)
private val WelcomeOrange = Color(0xFFD77A1B)

@Composable
internal fun LoginBackdrop(modifier: Modifier = Modifier) {
    val paw = rememberVectorPainter(AccessIcons.Paw)
    val heart = rememberVectorPainter(AccessIcons.Heart)
    Canvas(modifier) {
        val width = size.width
        val height = size.height
        drawPath(
            Path().apply {
                moveTo(0f, height * 0.28f)
                cubicTo(width * 0.24f, height * 0.31f, width * 0.24f, height * 0.46f, width * 0.58f, height * 0.42f)
                cubicTo(width * 0.83f, height * 0.40f, width * 0.91f, height * 0.35f, width, height * 0.31f)
                lineTo(width, height)
                lineTo(0f, height)
                close()
            },
            color = Secondary.copy(alpha = 0.36f)
        )
        drawPath(
            Path().apply {
                moveTo(0f, height * 0.47f)
                cubicTo(width * 0.24f, height * 0.43f, width * 0.47f, height * 0.60f, width * 0.76f, height * 0.54f)
                quadraticTo(width * 0.91f, height * 0.51f, width, height * 0.45f)
                lineTo(width, height)
                lineTo(0f, height)
                close()
            },
            color = Secondary.copy(alpha = 0.45f)
        )

        val markSize = minOf(31.dp.toPx(), width * 0.10f)
        for ((position, angle) in listOf(
            Offset(0.07f, 0.105f) to -19f,
            Offset(0.91f, 0.067f) to 18f,
            Offset(0.18f, 0.285f) to -12f,
            Offset(0.92f, 0.236f) to 23f
        )) {
            val center = Offset(position.x * width, position.y * height)
            rotate(angle, pivot = center) {
                translate(center.x - markSize / 2, center.y - markSize / 2) {
                    with(paw) { draw(Size(markSize, markSize), alpha = 0.16f, colorFilter = WelcomeDecorTint) }
                }
            }
        }
        for ((position, angle) in listOf(Offset(0.09f, 0.225f) to -24f, Offset(0.85f, 0.305f) to 16f)) {
            val center = Offset(position.x * width, position.y * height)
            rotate(angle, pivot = center) {
                translate(center.x - markSize / 2, center.y - markSize / 2) {
                    with(heart) { draw(Size(markSize, markSize), alpha = 0.14f, colorFilter = WelcomeDecorTint) }
                }
            }
        }
    }
}

@Composable
internal fun LoginTitleAccents(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val centerY = size.height * 0.56f
        val inset = 12.dp.toPx()
        for ((outerX, direction) in listOf(inset to 1f, size.width - inset to -1f)) {
            for (stroke in -1..1) {
                drawLine(
                    color = WelcomeOrange,
                    start = Offset(outerX, centerY + stroke * 8.dp.toPx()),
                    end = Offset(outerX + direction * 9.dp.toPx(), centerY + stroke * 4.dp.toPx()),
                    strokeWidth = 2.dp.toPx(),
                    cap = StrokeCap.Round
                )
            }
        }
    }
}

@Composable
internal fun LoginUnderline(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        drawPath(
            path = Path().apply {
                moveTo(1.dp.toPx(), size.height * 0.77f)
                quadraticTo(size.width * 0.49f, -size.height * 0.08f, size.width - 1.dp.toPx(), size.height * 0.36f)
            },
            color = WelcomeOrange,
            style = Stroke(1.75.dp.toPx(), cap = StrokeCap.Round)
        )
    }
}
