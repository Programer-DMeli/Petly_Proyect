package com.petly_app.ui.auth

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import com.petly_app.R
import kotlin.math.roundToInt
import kotlinx.coroutines.delay

private const val AtlasColumns = 4
private const val AtlasRows = 2
private const val RoundEyesOpen = 0
private const val DogRelaxedEyes = 1
private const val DogHalfBlink = 2
private const val DogEyesClosed = 3
private const val CatRelaxedEyes = 4
private const val CatHalfBlink = 5
private const val CatEyesClosed = 6

@Composable
internal fun BlinkingPets(modifier: Modifier = Modifier) {
    val atlas = ImageBitmap.imageResource(R.drawable.login_pets_atlas)
    val frameSize = IntSize(atlas.width / AtlasColumns, atlas.height / AtlasRows)
    val frame = remember { mutableIntStateOf(RoundEyesOpen) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    if (!LocalInspectionMode.current) {
        LaunchedEffect(lifecycle) {
            val motion = coroutineContext[MotionDurationScale]
            lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
                suspend fun blink(relaxed: Int, half: Int, closed: Int) {
                    if (motion?.scaleFactor == 0f) return
                    frame.intValue = relaxed
                    delay(35)
                    frame.intValue = half
                    delay(50)
                    frame.intValue = closed
                    delay(85)
                    frame.intValue = half
                    delay(55)
                    frame.intValue = relaxed
                    delay(35)
                    frame.intValue = RoundEyesOpen
                }

                try {
                    while (true) {
                        delay(2_600)
                        blink(DogRelaxedEyes, DogHalfBlink, DogEyesClosed)
                        delay(1_150)
                        blink(CatRelaxedEyes, CatHalfBlink, CatEyesClosed)
                    }
                } finally {
                    frame.intValue = RoundEyesOpen
                }
            }
        }
    }
    Canvas(modifier.aspectRatio(frameSize.width.toFloat() / frameSize.height)) {
        val index = frame.intValue
        drawImage(
            image = atlas,
            srcOffset = IntOffset(index % AtlasColumns * frameSize.width, index / AtlasColumns * frameSize.height),
            srcSize = frameSize,
            dstSize = IntSize(size.width.roundToInt().coerceAtLeast(1), size.height.roundToInt().coerceAtLeast(1))
        )
    }
}

@Composable
internal fun LoginHeroBackdrop(modifier: Modifier, accent: Color) {
    Canvas(modifier) {
        for (side in listOf(0f, 1f)) {
            val direction = if (side == 0f) 1f else -1f
            fun x(fraction: Float) = size.width * (side + direction * fraction)

            drawPath(
                Path().apply {
                    moveTo(x(0f), 0f)
                    cubicTo(x(0.15f), size.height * 0.34f, x(0.15f), size.height * 0.83f, x(0.20f), size.height)
                    lineTo(x(0f), size.height)
                    close()
                },
                color = Color(0xFFBDEEDF)
            )
            val lines = listOf(
                Offset(0.18f, 0.29f) to Offset(0.205f, 0.32f),
                Offset(0.192f, 0.17f) to Offset(0.22f, 0.25f),
                Offset(0.228f, 0.13f) to Offset(0.238f, 0.22f)
            )
            for ((start, end) in lines) {
                drawLine(
                    color = accent,
                    start = Offset(x(start.x), size.height * start.y),
                    end = Offset(x(end.x), size.height * end.y),
                    strokeWidth = size.width * 0.008f,
                    cap = StrokeCap.Round
                )
            }
        }
    }
}

@Composable
internal fun LoginFooterGround(modifier: Modifier) {
    Canvas(modifier) {
        drawPath(
            Path().apply {
                moveTo(0f, size.height * 0.66f)
                quadraticTo(size.width / 2, size.height * 0.31f, size.width, size.height * 0.66f)
                lineTo(size.width, size.height)
                lineTo(0f, size.height)
                close()
            },
            color = Color(0xFFDEF8EF)
        )
    }
}
