import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, Observable, of, throwError } from 'rxjs';
import { EstadoGuardado, Publicacion } from '../models/publicacion';
import { PublicacionesApi } from './publicaciones-api';

// Acciones sobre una publicación que se repiten en varias páginas (detalle, tablero, etc.).
// La lógica vive acá una sola vez, en lugar de copiarse en cada página.
@Injectable({ providedIn: 'root' })
export class AccionesPublicacion {
  private api = inject(PublicacionesApi);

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
}
