import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import {
  EstadoGuardado,
  OrdenPublicaciones,
  PaginaCompartidas,
  PaginaPublicaciones,
  Publicacion,
  RankingRespuesta,
  RespuestaCompartir,
} from '../models/publicacion';
import { UsuarioBusqueda } from '../models/usuario';
import { Comentario, PaginaComentarios } from '../models/comentario';

export interface RespuestaLike {
  likesCount: number;
  meGusta: boolean;
}

@Injectable({ providedIn: 'root' })
export class PublicacionesApi {
  private http = inject(HttpClient);
  private api = `${environment.apiUrl}/publicaciones`;

  listar(p: {
    orden: OrdenPublicaciones;
    offset: number;
    limit: number;
    usuario?: string;
    categoria?: string;
  }) {
    let params = new HttpParams()
      .set('orden', p.orden)
      .set('offset', p.offset)
      .set('limit', p.limit);
    if (p.usuario) params = params.set('usuario', p.usuario);
    if (p.categoria) params = params.set('categoria', p.categoria);
    return this.http.get<PaginaPublicaciones>(this.api, { params });
  }

  // Pantalla "Guardados": el usuario sale de la cookie, nunca de la URL
  listarGuardadas(p: { offset: number; limit: number }) {
    const params = new HttpParams().set('offset', p.offset).set('limit', p.limit);
    return this.http.get<PaginaPublicaciones>(`${this.api}/guardadas`, { params });
  }

  // Pantalla "Compartidos": lo que OTROS le compartieron al usuario de la cookie.
  // No se manda ningún id de usuario: el servidor lo saca del token.
  listarCompartidas(p: { offset: number; limit: number }) {
    const params = new HttpParams().set('offset', p.offset).set('limit', p.limit);
    return this.http.get<PaginaCompartidas>(`${this.api}/compartidas`, { params });
  }

  obtenerPorId(id: string) {
    return this.http.get<Publicacion>(`${this.api}/${id}`);
  }

  ranking(periodo: 'semana' | 'mes' | 'total' = 'semana', limit: number = 10) {
    const params = new HttpParams().set('periodo', periodo).set('limit', limit);
    return this.http.get<RankingRespuesta>(`${this.api}/ranking`, { params });
  }

  crear(datos: FormData) {
    return this.http.post<Publicacion>(this.api, datos);
  }

  eliminar(id: string) {
    return this.http.delete(`${this.api}/${id}`);
  }

  darMeGusta(id: string) {
    return this.http.post<RespuestaLike>(`${this.api}/${id}/like`, {});
  }

  quitarMeGusta(id: string) {
    return this.http.delete<RespuestaLike>(`${this.api}/${id}/like`);
  }

  // Guardados (el usuario sale de la cookie: no se manda nada en el body)
  guardar(id: string) {
    return this.http.post<EstadoGuardado>(`${this.api}/${id}/guardar`, {});
  }

  quitarGuardado(id: string) {
    return this.http.post<EstadoGuardado>(`${this.api}/${id}/quitar-guardado`, {});
  }

  // Compartir
  // Busca usuarios por el comienzo del nombre de usuario (el servidor excluye al usuario actual)
  buscarUsuarios(q: string, limit = 8) {
    const params = new HttpParams().set('q', q).set('limit', limit);
    return this.http.get<UsuarioBusqueda[]>(`${environment.apiUrl}/users/buscar`, { params });
  }

  // Solo se manda el destinatario: quién comparte lo saca el servidor de la cookie
  compartir(id: string, destinatarioId: string) {
    return this.http.post<RespuestaCompartir>(`${this.api}/${id}/compartir`, { destinatarioId });
  }

  // Comentarios
  listarComentarios(publicacionId: string, offset = 0, limit = 5) {
    const params = new HttpParams().set('offset', offset).set('limit', limit);
    return this.http.get<PaginaComentarios>(`${this.api}/${publicacionId}/comentarios`, { params });
  }

  crearComentario(publicacionId: string, mensaje: string) {
    return this.http.post<Comentario>(`${this.api}/${publicacionId}/comentarios`, { mensaje });
  }

  actualizarComentario(publicacionId: string, comentarioId: string, mensaje: string) {
    return this.http.put<Comentario>(`${this.api}/${publicacionId}/comentarios/${comentarioId}`, { mensaje });
  }
}
