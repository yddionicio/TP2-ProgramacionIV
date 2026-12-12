import { LiveAnnouncer } from '@angular/cdk/a11y';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  map,
  merge,
  Observable,
  of,
  Subject,
  switchMap,
} from 'rxjs';
import { ImagenFallbackDirective } from '../../directives/imagen-fallback.directive';
import { ResaltarDirective } from '../../directives/resaltar.directive';
import { UsuarioBusqueda } from '../../models/usuario';
import { PublicacionesApi } from '../../services/publicaciones-api';

// Lo que recibe el diálogo: solo lo necesario de la publicación
export interface CompartirDialogData {
  id: string;
  titulo: string;
}

// Lo que devuelve al cerrarse (undefined si la persona canceló)
export type ResultadoCompartir =
  | { tipo: 'compartida'; compartidosCount: number; nombreUsuario: string }
  | { tipo: 'no-existe' }; // 404 de la publicación: la página decide qué hacer

type EstadoBusqueda = 'ayuda' | 'cargando' | 'vacio' | 'error' | 'resultados';

// Resultado de UNA búsqueda (o la indicación de mostrar la ayuda)
type RespuestaBusqueda =
  | { tipo: 'ayuda' }
  | { tipo: 'ok'; usuarios: UsuarioBusqueda[] }
  | { tipo: 'error' };

const MINIMO_LETRAS = 2;

@Component({
  selector: 'app-compartir-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    ImagenFallbackDirective,
    ResaltarDirective,
  ],
  templateUrl: './compartir-dialog.html',
  styleUrl: './compartir-dialog.scss',
})
export class CompartirDialog {
  data = inject<CompartirDialogData>(MAT_DIALOG_DATA);
  private ref = inject(MatDialogRef<CompartirDialog, ResultadoCompartir>);
  private api = inject(PublicacionesApi);
  private anunciador = inject(LiveAnnouncer);

  busqueda = new FormControl('', { nonNullable: true });
  estado = signal<EstadoBusqueda>('ayuda');
  usuarios = signal<UsuarioBusqueda[]>([]);
  enviando = signal(false); // compartir en curso: se ignoran los demás clics
  mensajeError = signal(''); // error al compartir (se muestra dentro del diálogo)

  // "Reintentar" (o refrescar después de un 404 de usuario) vuelve a buscar lo mismo
  private reintentar$ = new Subject<void>();

  constructor() {
    // Lo que escribe la persona, ya "tranquilo": sin espacios, sin repetir y sin pedir en cada tecla
    const textoEscrito$ = this.busqueda.valueChanges.pipe(
      map((texto) => texto.trim()),
      debounceTime(300), // espera 300 ms sin teclear antes de buscar
      distinctUntilChanged(), // "ana" → "ana " no vuelve a buscar
    );
    // Reintentar usa el texto actual, aunque no haya cambiado (por eso va después del distinct)
    const reintento$ = this.reintentar$.pipe(map(() => this.busqueda.value.trim()));

    merge(textoEscrito$, reintento$)
      .pipe(
        // switchMap CANCELA la búsqueda anterior si llega un texto nuevo:
        // nunca se pisa una respuesta vieja sobre una nueva
        switchMap((q) => this.buscar(q)),
        takeUntilDestroyed(), // se desuscribe sola cuando se cierra el diálogo
      )
      .subscribe((r) => this.mostrar(r));
  }

  private buscar(q: string): Observable<RespuestaBusqueda> {
    if (q.length < MINIMO_LETRAS) return of({ tipo: 'ayuda' }); // ni consultamos al servidor
    this.estado.set('cargando');
    return this.api.buscarUsuarios(q).pipe(
      map((usuarios): RespuestaBusqueda => ({ tipo: 'ok', usuarios })),
      // catchError ADENTRO del switchMap: el error corta solo esta búsqueda, no el flujo entero.
      // Si estuviera afuera, después del primer error el buscador dejaría de funcionar.
      catchError(() => of<RespuestaBusqueda>({ tipo: 'error' })),
    );
  }

  private mostrar(r: RespuestaBusqueda) {
    if (r.tipo === 'ayuda') {
      this.usuarios.set([]);
      this.estado.set('ayuda');
    } else if (r.tipo === 'error') {
      this.usuarios.set([]);
      this.estado.set('error');
    } else {
      this.usuarios.set(r.usuarios);
      this.estado.set(r.usuarios.length === 0 ? 'vacio' : 'resultados');
    }
  }

  reintentar() {
    this.reintentar$.next();
  }

  elegir(u: UsuarioBusqueda) {
    if (this.enviando()) return; // ignora clics mientras se envía
    this.enviando.set(true);
    this.mensajeError.set('');

    this.api.compartir(this.data.id, u._id).subscribe({
      next: (r) => {
        // LiveAnnouncer usa una región aria-live global: se lee aunque el diálogo ya se cerró
        this.anunciador.announce(`Compartiste esta publicación con @${u.nombreUsuario}`, 'polite');
        this.ref.close({
          tipo: 'compartida',
          compartidosCount: r.compartidosCount,
          nombreUsuario: u.nombreUsuario,
        });
      },
      error: (e: HttpErrorResponse) => {
        this.enviando.set(false);
        this.manejarError(e, u);
      },
    });
  }

  private manejarError(e: HttpErrorResponse, u: UsuarioBusqueda) {
    if (e.status === 401) return; // ya lo maneja el interceptor (modal + login)
    if (e.status === 409) {
      this.mensajeError.set(`Ya compartiste esta publicación con @${u.nombreUsuario}`);
      return;
    }
    if (e.status === 400) {
      this.mensajeError.set(this.textoDelServidor(e) ?? 'No se pudo compartir la publicación.');
      return;
    }
    if (e.status === 404) {
      // El servidor responde 404 en dos casos; los distinguimos por su mensaje
      if (this.textoDelServidor(e)?.includes('usuario')) {
        this.mensajeError.set('Ese usuario ya no está disponible');
        this.reintentar(); // refrescamos la lista para que desaparezca
      } else {
        this.ref.close({ tipo: 'no-existe' }); // la publicación ya no existe
      }
      return;
    }
    this.mensajeError.set('No pudimos compartir la publicación. Intentá nuevamente.');
  }

  // Nest puede mandar el mensaje como texto o como lista (errores de validación)
  private textoDelServidor(e: HttpErrorResponse): string | undefined {
    const m = e.error?.message;
    return Array.isArray(m) ? m.join('. ') : m;
  }
}
