import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { PublicacionCard } from '../../components/publicacion-card/publicacion-card';
import { Publicacion } from '../../models/publicacion';
import { AccionesPublicacion } from '../../services/acciones-publicacion';
import { PublicacionesApi } from '../../services/publicaciones-api';
import { Sesion } from '../../services/sesion';

@Component({
  selector: 'app-guardados',
  imports: [RouterLink, MatButtonModule, MatPaginatorModule, PublicacionCard],
  templateUrl: './guardados.html',
  styleUrl: './guardados.scss',
})
export class Guardados implements OnInit {
  private api = inject(PublicacionesApi);
  private acciones = inject(AccionesPublicacion);
  private sesion = inject(Sesion);

  publicaciones = signal<Publicacion[]>([]);
  total = signal(0);
  cargando = signal(false);
  error = signal<string | null>(null);
  guardandoIds = signal<Set<string>>(new Set()); // tarjetas con una petición de quitar en curso
  anuncio = signal(''); // texto que lee el lector de pantalla (aria-live)
  pageIndex = 0;
  pageSize = 12;

  ngOnInit() {
    this.cargar();
  }

  // silencioso = true: recarga "por detrás", sin reemplazar la grilla por el estado de cargando
  cargar(silencioso = false) {
    if (!silencioso) {
      this.cargando.set(true);
      this.error.set(null);
    }
    this.api.listarGuardadas({ offset: this.pageIndex * this.pageSize, limit: this.pageSize }).subscribe({
      next: (r) => {
        // Si la página quedó vacía y no es la primera, vamos a la anterior
        if (r.items.length === 0 && this.pageIndex > 0) {
          this.pageIndex--;
          this.cargar(silencioso);
          return;
        }
        this.publicaciones.set(r.items);
        this.total.set(r.total);
        this.cargando.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.cargando.set(false);
        if (e.status === 401) return; // ya lo maneja el interceptor
        if (silencioso) return; // la lista que se ve sigue siendo válida: no la tapamos con un error
        this.error.set(
          e.status === 0
            ? 'No pudimos comunicarnos con el servidor. Por favor, comprobá tu conexión a internet e intentá nuevamente.'
            : (e.error?.message ?? 'Ocurrió un error al cargar tus publicaciones guardadas.'),
        );
      },
    });
  }

  cambiarPagina(e: PageEvent) {
    this.pageIndex = e.pageIndex;
    this.pageSize = e.pageSize;
    this.cargar();
  }

  alternarMeGusta(p: Publicacion) {
    this.acciones.alternarMeGusta(p).subscribe({
      next: (r) => {
        this.publicaciones.update((l) =>
          l.map((x) => (x._id === p._id ? { ...x, likesCount: r.likesCount, meGusta: r.meGusta } : x)),
        );
      },
      error: (e: HttpErrorResponse) => {
        if (this.manejarErrorComun(e, p)) return;
        this.acciones.aviso('Reacción no registrada', this.acciones.mensajeErrorMeGusta(e));
      },
    });
  }

  // En esta pantalla todas están guardadas: el botón siempre QUITA
  alternarGuardado(p: Publicacion) {
    if (this.guardandoIds().has(p._id)) return; // evita el doble clic
    this.marcarGuardando(p._id, true);
    this.acciones.alternarGuardado(p).subscribe({
      next: (estado) => {
        this.marcarGuardando(p._id, false);
        if (estado.guardada) {
          // Raro, pero posible (otra pestaña): el servidor dice que sigue guardada
          this.publicaciones.update((l) => l.map((x) => (x._id === p._id ? { ...x, ...estado } : x)));
          return;
        }
        // El servidor confirmó: la tarjeta sale al instante...
        this.sacarDeLaLista(p._id);
        this.anunciar('Quitaste la publicación de tus guardados');
        // ...y después pedimos la página otra vez para rellenarla y tener el total real
        this.cargar(true);
      },
      error: (e: HttpErrorResponse) => {
        this.marcarGuardando(p._id, false);
        if (this.manejarErrorComun(e, p)) return;
        this.acciones.aviso(
          'No se pudo quitar',
          e.error?.message ?? 'No pudimos actualizar tus guardados. Intentá nuevamente.',
        );
      },
    });
  }

  puedeEliminar(p: Publicacion) {
    return this.sesion.usuario()?._id === p.autor._id || this.sesion.esAdmin();
  }

  eliminar(p: Publicacion) {
    this.acciones.eliminar(p).subscribe({
      next: (eliminada) => {
        if (eliminada) this.cargar();
      },
      error: (e: HttpErrorResponse) => {
        if (this.manejarErrorComun(e, p)) return;
        this.acciones.aviso('No se pudo eliminar', this.acciones.mensajeErrorEliminar(e));
      },
    });
  }

  // 401: lo maneja el interceptor. 404: la publicación ya no existe, se avisa y sale de la lista.
  // Devuelve true si el error ya quedó resuelto.
  private manejarErrorComun(e: HttpErrorResponse, p: Publicacion): boolean {
    if (e.status === 401) return true;
    if (e.status === 404) {
      this.acciones.avisarQueNoExiste();
      this.sacarDeLaLista(p._id);
      this.cargar(true);
      return true;
    }
    return false;
  }

  private sacarDeLaLista(id: string) {
    this.publicaciones.update((l) => l.filter((x) => x._id !== id));
    this.total.update((t) => Math.max(0, t - 1));
  }

  private marcarGuardando(id: string, enCurso: boolean) {
    this.guardandoIds.update((s) => {
      const copia = new Set(s); // Set nuevo: la signal detecta el cambio
      if (enCurso) copia.add(id);
      else copia.delete(id);
      return copia;
    });
  }

  // Vaciamos y volvemos a escribir el texto para que el lector lo lea aunque se repita
  private anunciar(texto: string) {
    this.anuncio.set('');
    setTimeout(() => this.anuncio.set(texto));
  }
}
