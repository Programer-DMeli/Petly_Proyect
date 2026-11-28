package com.petly_app.ui.auth

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import com.petly_app.R

private val LoginGreen = Color(0xFF065C4B)
private val LoginMint = Color(0xFFDEF8F0)
private val LoginOrange = Color(0xFFAA4A00)
private val LoginFieldIcon = Color(0xFF587E79)
private val LoginFieldBorder = Color(0xFFB9DCD3)
private val LoginTypeStyle = TextStyle(fontFamily = FontFamily.SansSerif, fontSize = 15.sp, color = LoginGreen)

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
    // Keep credentials in memory only; never put the password into saved instance state.
    var password by remember { mutableStateOf("") }
    var passwordVisible by rememberSaveable { mutableStateOf(false) }
    var developerOptions by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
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
        ProvideTextStyle(LoginTypeStyle) {
            Column(
                Modifier.fillMaxSize()
                    .background(Brush.verticalGradient(listOf(LoginMint, Color(0xFFF0FBF7))))
                    .imePadding()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 10.dp)
                    .padding(top = 12.dp, bottom = 14.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                LoginHero(Modifier.widthIn(max = 460.dp).fillMaxWidth().zIndex(1f))
                Surface(
                    modifier = Modifier.widthIn(max = 460.dp).fillMaxWidth(),
                    shape = RoundedCornerShape(36.dp),
                    color = Color.White,
                    shadowElevation = 2.dp
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Column(Modifier.padding(start = 28.dp, end = 28.dp, top = 36.dp)) {
                            Text(
                                "Inicia sesión",
                                modifier = Modifier.semantics { heading() },
                                style = LoginTypeStyle.copy(
                                    fontSize = 25.sp, lineHeight = 30.sp, fontWeight = FontWeight.Bold
                                )
                            )
                            Spacer(Modifier.height(12.dp))
                            LoginField(
                                value = email,
                                onValueChange = { email = it },
                                placeholder = "Ej. miusuario@correo.com",
                                label = "Correo electrónico",
                                tag = "login_email",
                                enabled = !state.busy,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
                                icon = AccessIcons.Person
                            )
                            Spacer(Modifier.height(12.dp))
                            LoginField(
                                value = password,
                                onValueChange = { password = it },
                                placeholder = "Tu contraseña",
                                label = "Contraseña",
                                tag = "login_password",
                                enabled = !state.busy,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                                keyboardActions = KeyboardActions(onDone = { submit() }),
                                transformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                                icon = AccessIcons.Lock,
                                trailing = {
                                    IconButton(onClick = { passwordVisible = !passwordVisible }, enabled = !state.busy) {
                                        Icon(
                                            AccessIcons.Eye,
                                            if (passwordVisible) "Ocultar contraseña" else "Mostrar contraseña",
                                            tint = LoginFieldIcon
                                        )
                                    }
                                }
                            )
                            TextButton(
                                onClick = onRecovery,
                                enabled = !state.busy,
                                modifier = Modifier.align(Alignment.End),
                                contentPadding = PaddingValues(horizontal = 2.dp)
                            ) {
                                Text("¿Olvidaste tu contraseña?", color = LoginOrange, fontSize = 14.sp)
                            }
                            state.error?.let {
                                Text(
                                    it,
                                    color = MaterialTheme.colorScheme.error,
                                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                                    style = LoginTypeStyle.copy(fontSize = 13.sp)
                                )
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
                                    style = LoginTypeStyle.copy(fontSize = 13.sp)
                                )
                            }
                            Spacer(Modifier.height(8.dp))
                            Button(
                                onClick = submit,
                                enabled = canSubmit,
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("login_submit"),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = LoginGreen,
                                    disabledContainerColor = Color(0xFF3F776C),
                                    disabledContentColor = Color.White
                                )
                            ) {
                                if (state.busy) {
                                    CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                                    Spacer(Modifier.width(8.dp))
                                }
                                Text(
                                    if (state.busy) "Ingresando…" else "Iniciar sesión",
                                    style = LoginTypeStyle.copy(fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Color.White)
                                )
                            }
                            FlowRow(
                                Modifier.fillMaxWidth().padding(top = 7.dp),
                                horizontalArrangement = Arrangement.Center
                            ) {
                                Text(
                                    "¿Aún no tienes una cuenta?",
                                    modifier = Modifier.align(Alignment.CenterVertically),
                                    textAlign = TextAlign.Center,
                                    fontSize = 14.sp
                                )
                                TextButton(
                                    onClick = onRegister, enabled = !state.busy,
                                    contentPadding = PaddingValues(horizontal = 5.dp)
                                ) {
                                    Text("Regístrate", color = LoginOrange, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                        LoginFooter()
                    }
                }
                if (onPreview != null) {
                    TextButton(onClick = { developerOptions = true }, enabled = !state.busy) {
                        Text("Opciones de desarrollo", color = LoginGreen, fontSize = 12.sp)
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
private fun LoginHero(modifier: Modifier = Modifier) {
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(AccessIcons.Paw, null, tint = LoginGreen, modifier = Modifier.size(39.dp))
            Text(
                "Petly",
                style = LoginTypeStyle.copy(fontSize = 36.sp, lineHeight = 42.sp, fontWeight = FontWeight.ExtraBold)
            )
        }
        Spacer(Modifier.height(9.dp))
        Text(
            "Un abrazo que cambia vidas",
            modifier = Modifier.padding(horizontal = 12.dp),
            style = LoginTypeStyle.copy(fontSize = 22.sp, lineHeight = 27.sp, fontWeight = FontWeight.Bold),
            textAlign = TextAlign.Center
        )
        Text(
            "Bienvenido a Petly",
            modifier = Modifier.padding(top = 4.dp, start = 12.dp, end = 12.dp),
            color = Color(0xFF087E63),
            fontSize = 18.sp,
            textAlign = TextAlign.Center
        )
        Box(
            Modifier.fillMaxWidth().padding(top = 12.dp),
            contentAlignment = Alignment.BottomCenter
        ) {
            LoginHeroBackdrop(Modifier.matchParentSize(), LoginGreen)
            BlinkingPets(
                Modifier.fillMaxWidth(0.64f).offset(y = 20.dp)
            )
        }
    }
}

@Composable
private fun LoginField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    label: String,
    tag: String,
    enabled: Boolean,
    keyboardOptions: KeyboardOptions,
    icon: ImageVector,
    keyboardActions: KeyboardActions = KeyboardActions.Default,
    transformation: VisualTransformation = VisualTransformation.None,
    trailing: (@Composable () -> Unit)? = null
) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, fontWeight = FontWeight.SemiBold, modifier = Modifier.clearAndSetSemantics {})
        OutlinedTextField(
            value = value,
            onValueChange = onValueChange,
            modifier = Modifier.fillMaxWidth().testTag(tag).semantics { contentDescription = label },
            enabled = enabled,
            singleLine = true,
            textStyle = LoginTypeStyle,
            placeholder = { Text(placeholder, style = LoginTypeStyle.copy(color = LoginFieldIcon)) },
            keyboardOptions = keyboardOptions,
            keyboardActions = keyboardActions,
            visualTransformation = transformation,
            leadingIcon = {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(icon, null, tint = LoginFieldIcon, modifier = Modifier.padding(horizontal = 12.dp).size(20.dp))
                    VerticalDivider(Modifier.height(24.dp).padding(end = 6.dp), color = LoginFieldBorder)
                }
            },
            trailingIcon = trailing,
            shape = RoundedCornerShape(12.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedContainerColor = Color(0xFFF2FAF8),
                unfocusedContainerColor = Color(0xFFF2FAF8),
                disabledContainerColor = Color(0xFFF2F7F5),
                focusedBorderColor = LoginGreen,
                unfocusedBorderColor = LoginFieldBorder,
                cursorColor = LoginGreen
            )
        )
    }
}

@Composable
private fun LoginFooter() {
    Box(Modifier.fillMaxWidth().height(90.dp), contentAlignment = Alignment.BottomCenter) {
        LoginFooterGround(Modifier.matchParentSize())
        Image(
            painterResource(R.drawable.login_footer),
            contentDescription = null,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp).padding(bottom = 13.dp)
        )
    }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 800)
@Composable
private fun LoginReferencePreview() {
    LoginScreen(AuthUiState(), { _, _ -> }, {}, {})
}
