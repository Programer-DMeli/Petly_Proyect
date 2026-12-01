package com.petly_app.ui.auth

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.petly_app.R
import com.petly_app.ui.theme.Petly_appTheme
import com.petly_app.ui.theme.TextSecondary

private val LoginGreen = Color(0xFF065C4B)
private val LoginMint = Color(0xFFDEF8F0)
private val LoginFieldBorder = Color(0xFF789A92)
private val LoginFieldSurface = Color(0xFFEEF6F4)
private val LoginCardSurface = Color(0xFFFBFDFC)

@Composable
fun LoginScreen(
    state: AuthUiState,
    onLogin: (String, String) -> Unit,
    onRegister: () -> Unit,
    onCheckConnection: () -> Unit,
    onPreview: (() -> Unit)? = null,
    onRecovery: () -> Unit = {}
) {
    var email by rememberSaveable { mutableStateOf("") }
    // La contraseña se mantiene en memoria, fuera del estado guardado.
    var password by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }
    var developerOptions by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    val passwordFocus = remember { FocusRequester() }
    val errorPosition = remember { BringIntoViewRequester() }
    val accountRemaining = if (state.blockedEmail == email.trim().lowercase()) state.lockRemainingSeconds else 0
    val remaining = maxOf(accountRemaining, state.rateLimitRemainingSeconds)
    val canSubmit = !state.busy && remaining == 0 && email.isNotBlank() && password.isNotBlank()
    val submit = {
        if (canSubmit) {
            focus.clearFocus()
            onLogin(email, password)
        }
    }

    AccessTheme {
        BoxWithConstraints(
            Modifier.fillMaxSize()
                .background(Brush.verticalGradient(listOf(Color(0xFFEAFBF5), Color(0xFFF4FCF9), LoginMint)))
                .safeDrawingPadding()
                .imePadding()
        ) {
            LoginBackdrop(Modifier.matchParentSize())
            val largeText = LocalDensity.current.fontScale > 1.15f
            val compact = maxWidth < 360.dp || largeText
            val imageHeight = when {
                maxHeight < 570.dp -> 118.dp
                compact -> 164.dp
                else -> 234.dp
            }
            Column(
                Modifier.fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp)
                    .padding(top = 12.dp, bottom = 14.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                LoginHero(
                    compact = compact,
                    imageHeight = imageHeight,
                    modifier = Modifier.widthIn(max = 460.dp).fillMaxWidth()
                )
                Surface(
                    modifier = Modifier.widthIn(max = 460.dp).fillMaxWidth(),
                    shape = RoundedCornerShape(30.dp),
                    color = LoginCardSurface,
                    shadowElevation = 3.dp
                ) {
                    Column(
                        Modifier.padding(horizontal = if (compact) 18.dp else 24.dp, vertical = 20.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Text(
                            "Inicia sesión",
                            modifier = Modifier.semantics { heading() },
                            style = MaterialTheme.typography.displayLarge.copy(
                                fontSize = if (compact) 28.sp else 33.sp,
                                lineHeight = if (compact) 34.sp else 39.sp
                            ),
                            color = LoginGreen
                        )
                        LoginField(
                            value = email,
                            onValueChange = { email = it },
                            placeholder = "Ej. tucorreo@correo.com",
                            label = "Correo electrónico",
                            tag = "login_email",
                            enabled = !state.busy,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
                            keyboardActions = KeyboardActions(onNext = { passwordFocus.requestFocus() }),
                            icon = AccessIcons.Mail
                        )
                        LoginField(
                            value = password,
                            onValueChange = { password = it },
                            label = "Contraseña",
                            tag = "login_password",
                            enabled = !state.busy,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                            keyboardActions = KeyboardActions(onDone = { submit() }),
                            transformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                            icon = AccessIcons.Lock,
                            modifier = Modifier.focusRequester(passwordFocus),
                            trailing = {
                                IconButton(
                                    onClick = { passwordVisible = !passwordVisible },
                                    enabled = !state.busy,
                                    modifier = Modifier.sizeIn(minWidth = 48.dp, minHeight = 48.dp)
                                ) {
                                    Icon(
                                        if (passwordVisible) AccessIcons.EyeOff else AccessIcons.Eye,
                                        if (passwordVisible) "Ocultar contraseña" else "Mostrar contraseña",
                                        tint = LoginGreen
                                    )
                                }
                            }
                        )
                        state.error?.let { error ->
                            Text(
                                error,
                                color = MaterialTheme.colorScheme.error,
                                modifier = Modifier.bringIntoViewRequester(errorPosition)
                                    .semantics { liveRegion = LiveRegionMode.Polite },
                                style = MaterialTheme.typography.bodyMedium
                            )
                            LaunchedEffect(error) { errorPosition.bringIntoView() }
                        }
                        if (remaining > 0) {
                            val waitLabel = "${remaining / 60}:${(remaining % 60).toString().padStart(2, '0')}"
                            val reason = if (state.rateLimitRemainingSeconds > 0) {
                                "Límite de peticiones alcanzado"
                            } else {
                                "Cuenta bloqueada temporalmente"
                            }
                            Text(
                                "$reason. Puedes volver a intentar en $waitLabel.",
                                color = MaterialTheme.colorScheme.error,
                                style = MaterialTheme.typography.bodyMedium
                            )
                        }
                        Button(
                            onClick = submit,
                            enabled = canSubmit,
                            shape = CircleShape,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp).testTag("login_submit"),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = LoginGreen,
                                contentColor = Color.White,
                                disabledContainerColor = Color(0xFF3F776C),
                                disabledContentColor = Color.White
                            )
                        ) {
                            if (state.busy) {
                                CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                                Spacer(Modifier.width(10.dp))
                            }
                            Text(
                                if (state.busy) "Ingresando…" else "Entrar",
                                fontSize = 20.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = Color.White
                            )
                            if (!state.busy) {
                                Spacer(Modifier.width(10.dp))
                                Icon(AccessIcons.Arrow, contentDescription = null, modifier = Modifier.size(20.dp))
                            }
                        }
                        FlowRow(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            maxItemsInEachRow = if (compact) 1 else 2
                        ) {
                            LoginAction("Recuperar contraseña", enabled = !state.busy, onClick = onRecovery)
                            LoginAction("Crear cuenta", enabled = !state.busy, onClick = onRegister)
                        }
                    }
                }
                if (onPreview != null) {
                    TextButton(
                        onClick = { developerOptions = true },
                        enabled = !state.busy,
                        modifier = Modifier.heightIn(min = 48.dp)
                    ) {
                        Text("Opciones de desarrollo", color = LoginGreen)
                    }
                }
            }
            if (developerOptions) {
                AlertDialog(
                    onDismissRequest = { developerOptions = false },
                    title = { Text("Opciones de desarrollo") },
                    text = {
                        Column {
                            Text(state.connectionMessage ?: "Comprueba la conexión con el servidor.")
                            TextButton(onClick = onCheckConnection, enabled = !state.checkingConnection && !state.busy) {
                                Text(if (state.checkingConnection) "Comprobando…" else "Comprobar conexión")
                            }
                            TextButton(onClick = {
                                developerOptions = false
                                onPreview?.invoke()
                            }) {
                                Text("Ver pantallas de prueba")
                            }
                            Text("Datos ficticios. No inicia sesión ni guarda información en el servidor.")
                        }
                    },
                    confirmButton = {
                        TextButton(onClick = { developerOptions = false }) { Text("Cerrar") }
                    }
                )
            }
        }
    }
}

@Composable
private fun LoginHero(compact: Boolean, imageHeight: Dp, modifier: Modifier = Modifier) {
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        Row(
            modifier = Modifier.align(Alignment.Start).padding(start = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(AccessIcons.Paw, contentDescription = null, tint = LoginGreen, modifier = Modifier.size(25.dp))
            Text(
                "Petly",
                style = MaterialTheme.typography.displayMedium,
                color = LoginGreen
            )
        }
        Spacer(Modifier.height(if (compact) 16.dp else 24.dp))
        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
            if (!compact) LoginTitleAccents(Modifier.matchParentSize())
            Text(
                "Un abrazo que cambia vidas",
                modifier = Modifier.padding(horizontal = if (compact) 16.dp else 29.dp)
                    .widthIn(max = 335.dp)
                    .semantics { heading() },
                style = MaterialTheme.typography.displayLarge.copy(
                    fontSize = if (compact) 31.sp else 39.sp,
                    lineHeight = if (compact) 35.sp else 41.sp
                ),
                color = LoginGreen,
                textAlign = TextAlign.Center
            )
        }
        Spacer(Modifier.height(7.dp))
        Column(Modifier.padding(horizontal = 16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                "Bienvenido a Petly",
                style = MaterialTheme.typography.headlineLarge.copy(
                    fontSize = if (compact) 20.sp else 23.sp,
                    lineHeight = 28.sp
                ),
                color = LoginGreen,
                textAlign = TextAlign.Center
            )
            LoginUnderline(Modifier.align(Alignment.End).width(88.dp).height(7.dp))
        }
        Image(
            painter = painterResource(R.drawable.login_welcome_pets),
            contentDescription = null,
            modifier = Modifier.fillMaxWidth().height(imageHeight).padding(top = 8.dp)
        )
    }
}

@Composable
private fun LoginAction(label: String, enabled: Boolean, onClick: () -> Unit) {
    TextButton(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.heightIn(min = 48.dp),
        contentPadding = PaddingValues(horizontal = 4.dp, vertical = 8.dp),
        colors = ButtonDefaults.textButtonColors(contentColor = LoginGreen)
    ) {
        Text(
            label,
            fontWeight = FontWeight.Bold,
            textDecoration = TextDecoration.Underline,
            style = MaterialTheme.typography.bodyMedium
        )
    }
}

@Composable
private fun LoginField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    tag: String,
    enabled: Boolean,
    keyboardOptions: KeyboardOptions,
    icon: ImageVector,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    keyboardActions: KeyboardActions = KeyboardActions.Default,
    transformation: VisualTransformation = VisualTransformation.None,
    trailing: (@Composable () -> Unit)? = null
) {
    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Text(
            label,
            style = MaterialTheme.typography.titleLarge,
            color = LoginGreen,
            modifier = Modifier.clearAndSetSemantics {}
        )
        OutlinedTextField(
            value = value,
            onValueChange = onValueChange,
            modifier = modifier.fillMaxWidth().heightIn(min = 56.dp).testTag(tag)
                .semantics { contentDescription = label },
            enabled = enabled,
            singleLine = true,
            textStyle = MaterialTheme.typography.bodyLarge,
            placeholder = placeholder?.let { hint ->
                { Text(hint, color = TextSecondary, style = MaterialTheme.typography.bodyMedium) }
            },
            keyboardOptions = keyboardOptions,
            keyboardActions = keyboardActions,
            visualTransformation = transformation,
            leadingIcon = { Icon(icon, contentDescription = null, tint = LoginGreen, modifier = Modifier.size(20.dp)) },
            trailingIcon = trailing,
            shape = RoundedCornerShape(12.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedContainerColor = LoginFieldSurface,
                unfocusedContainerColor = LoginFieldSurface,
                disabledContainerColor = LoginFieldSurface,
                focusedBorderColor = LoginGreen,
                unfocusedBorderColor = LoginFieldBorder,
                cursorColor = LoginGreen
            )
        )
    }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 800)
@Preview(name = "Pantalla estrecha, texto ampliado", showBackground = true, widthDp = 320, heightDp = 640, fontScale = 1.3f)
@Composable
private fun LoginReferencePreview() {
    Petly_appTheme {
        LoginScreen(AuthUiState(), { _, _ -> }, {}, {})
    }
}
