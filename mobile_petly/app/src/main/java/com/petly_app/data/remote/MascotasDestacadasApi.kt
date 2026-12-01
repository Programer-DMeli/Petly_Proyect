package com.petly_app.data.remote

import retrofit2.http.GET

data class MascotaDestacada(
    val id: Long,
    val nombre: String,
    val edadMeses: Int?,
    val descripcion: String?,
    val fotografiaUrl: String?
)

interface MascotasDestacadasApi {
    @GET("api/catalogo/destacadas")
    suspend fun listar(): List<MascotaDestacada>
}
