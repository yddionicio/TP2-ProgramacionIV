import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { catchError, map, Observable, of, switchMap, tap, throwError } from 'rxjs';
import { EstadoGuardado, Publicacion } from '../models/publicacion';
import { ModalMensaje } from '../shared/modal-mensaje/modal-mensaje';
import { PublicacionesApi, RespuestaLike } from './publicaciones-api';

// Acciones sobre una publicación que se repiten en varias páginas (tablero, guardados, etc.).
// La lógica vive acá una sola vez, en lugar de copiarse en cada página.
// Cada página decide qué hacer con SU lista (actualizar una tarjeta, quitarla, recargar).
@Injectable({ providedIn: 'root' })
export class AccionesPublicacion {
  private api = inject(PublicacionesApi);
  private dialog = inject(MatDialog);

  // ---------- Me gusta ----------

  // Da o quita el me gusta según el estado actual. Devuelve la respuesta del servidor.
  alternarMeGusta(publicacion: Publicacion): Observable<RespuestaLike> {
    return publicacion.meGusta
      ? this.api.quitarMeGusta(publicacion._id)
      : this.api.darMeGusta(publicacion._id);
  }

  mensajeErrorMeGusta(e: HttpErrorResponse): string {
    return e.status === 401
      ? 'Debés haber iniciado sesión para interactuar con las publicaciones.'
      : (e.error?.message ??
          'No se pudo registrar tu reacción en este momento. Intentá nuevamente.');
  }

  // ---------- Guardados ----------

  // Guarda o quita según el estado actual y devuelve el estado REAL según el servidor.
  alternarGuardado(publicacion: Publicacion): Observable<EstadoGuardado> {
    const peticion = publicacion.guardada
      ? this.api.quitarGuardado(publicacion._id)
      : this.api.guardar(publicacion._id);

    return peticion.pipe(
      catchError((e: HttpErrorResponse) => {
        // 409: el servidor dice que YA estaba guardada (ej.: la guardaste en otra pestaña)
        if (e.status === 409) {
          return of({ guardada: true, guardadosCount: publicacion.guardadosCount });
        }
        // 400: el servidor dice que NO estaba guardada
        if (e.status === 400) {
          return of({ guardada: false, guardadosCount: publicacion.guardadosCount });
        }
        // Cualquier otro error (404, 401, 500...) lo maneja quien llamó
        return throwError(() => e);
      }),
    );
  }

  // ---------- Eliminar ----------

  // Pide confirmación con un modal; si se confirma, elimina y muestra el modal de éxito.
  // Emite true si se eliminó y false si la persona canceló. Los errores los maneja quien llamó.
  eliminar(publicacion: Publicacion): Observable<boolean> {
    return this.dialog
      .open(ModalMensaje, {
        data: {
          titulo: 'Eliminar publicación',
          mensaje: `¿Estás seguro de que querés eliminar "${publicacion.titulo}"? Esta acción no se puede deshacer.`,
          confirmar: true,
        },
      })
      .afterClosed()
      .pipe(
        switchMap((ok) => {
          if (!ok) return of(false);
          return this.api.eliminar(publicacion._id).pipe(
            tap(() =>
              this.dialog.open(ModalMensaje, {
                data: {
                  titulo: 'Publicación eliminada',
                  mensaje: 'La publicación fue eliminada correctamente.',
                },
              }),
            ),
            map(() => true),
          );
        }),
      );
  }

  mensajeErrorEliminar(e: HttpErrorResponse): string {
    return e.status === 403
      ? 'No tenés permisos para eliminar esta publicación.'
      : (e.error?.message ?? 'Ocurrió un error al intentar eliminar la publicación.');
  }

  // ---------- Modales ----------

  aviso(titulo: string, mensaje?: string) {
    return this.dialog.open(ModalMensaje, {
      data: { titulo, mensaje: mensaje ?? 'Ocurrió un error inesperado.' },
    });
  }

  // Modal común para cuando una acción responde 404 (la publicación fue dada de baja)
  avisarQueNoExiste() {
    return this.aviso('Publicación no disponible', 'Esta publicación ya no existe.');
  }
}
