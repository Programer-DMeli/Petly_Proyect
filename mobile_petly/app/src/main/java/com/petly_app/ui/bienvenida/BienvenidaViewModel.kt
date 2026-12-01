package com.petly_app.ui.bienvenida

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.petly_app.data.remote.MascotaDestacada
import com.petly_app.data.remote.MascotasDestacadasApi
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

sealed interface BienvenidaEstado {
    data object Cargando : BienvenidaEstado
    data object Error : BienvenidaEstado
    data class Catalogo(val mascotas: List<MascotaDestacada>) : BienvenidaEstado
}

class BienvenidaViewModel(private val api: MascotasDestacadasApi) : ViewModel() {
    private val _estado = MutableStateFlow<BienvenidaEstado>(BienvenidaEstado.Cargando)
    val estado = _estado.asStateFlow()
    private var carga: kotlinx.coroutines.Job? = null

    init { cargar() }

    fun cargar() {
        if (carga?.isActive == true) return
        carga = viewModelScope.launch {
            _estado.value = BienvenidaEstado.Cargando
            try {
                _estado.value = BienvenidaEstado.Catalogo(api.listar())
            } catch (error: Exception) {
                if (error is CancellationException) throw error
                _estado.value = BienvenidaEstado.Error
            }
        }
    }
}
