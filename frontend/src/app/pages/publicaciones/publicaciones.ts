import { TitleCasePipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { CrearPublicacion } from '../../components/crear-publicacion/crear-publicacion';
import { PublicacionCard } from '../../components/publicacion-card/publicacion-card';
import { OrdenPublicaciones, Publicacion } from '../../models/publicacion';
import { FiltrarPublicacionesPipe } from '../../pipes/filtrar-publicaciones-pipe';
import { PublicacionesApi } from '../../services/publicaciones-api';
import { AccionesPublicacion } from '../../services/acciones-publicacion';
import { Sesion } from '../../services/sesion';
import { ModalMensaje } from '../../shared/modal-mensaje/modal-mensaje';

const DESAFIOS_SEMANALES = [
  'Una solución para ahorrar energía en casa',
  'Una idea para reutilizar objetos cotidianos y reducir residuos',
  'Un consejo para mejorar tu productividad diaria sin estrés',
  'Un proyecto para aprender una nueva habilidad en comunidad',
  'Una solución digital simple para un problema cotidiano',
  'Una idea creativa para fomentar la lectura y la creatividad',
  'Un consejo práctico de bienestar y hábitos saludables',
  'Un proyecto solidario o colaborativo para ayudar a tu barrio',
];

// Etiqueta de cada orden. Record<OrdenPublicaciones, string> OBLIGA a que estén todos:
// si se agrega un orden al tipo y no se lo pone acá, el proyecto no compila.
const ETIQUETAS_ORDEN: Record<OrdenPublicaciones, string> = {
  fecha: 'Más recientes',
  likes: 'Más me gusta',
  guardados: 'Más guardadas',
  compartidos: 'Más compartidas',
};

// Opciones del selector "Ordenar por", en el mismo orden en que aparecen arriba
export const OPCIONES_ORDEN = (Object.keys(ETIQUETAS_ORDEN) as OrdenPublicaciones[]).map(
  (valor) => ({ valor, etiqueta: ETIQUETAS_ORDEN[valor] }),
);

function obtenerDesafioSemanal(): string {
  const ahora = new Date();
  const inicioAno = new Date(ahora.getFullYear(), 0, 1);
  const dias = Math.floor((ahora.getTime() - inicioAno.getTime()) / (24 * 60 * 60 * 1000));
  const numeroSemana = Math.floor(dias / 7);
  const indice = Math.abs(numeroSemana) % DESAFIOS_SEMANALES.length;
  return DESAFIOS_SEMANALES[indice];
}

@Component({
  selector: 'app-publicaciones',
  imports: [
    FormsModule,
    TitleCasePipe,
    MatButtonModule,
    MatChipsModule,
    MatSelectModule,
    MatFormFieldModule,
    MatInputModule,
    MatPaginatorModule,
    PublicacionCard,
    FiltrarPublicacionesPipe,
  ],
  templateUrl: './publicaciones.html',
  styleUrl: './publicaciones.scss',
})
export class Publicaciones implements OnInit {
  private api = inject(PublicacionesApi);
  private sesion = inject(Sesion);
  private dialog = inject(MatDialog);
  private acciones = inject(AccionesPublicacion);

  publicaciones = signal<Publicacion[]>([]);
  guardandoIds = signal<Set<string>>(new Set()); // tarjetas con una petición de guardar en curso
  total = signal(0);
  orden = signal<OrdenPublicaciones>('fecha');
  readonly opcionesOrden = OPCIONES_ORDEN; // para usarlas en el template
  categoriaFiltro = signal<string>('');
  busqueda = signal('');
  cargando = signal(false);
  desafioSemanal = signal<string>(obtenerDesafioSemanal());
  pageIndex = 0;
  pageSize = 12;

  ngOnInit() {
    this.cargar();
  }

  cargar() {
    this.cargando.set(true);
    this.api
      .listar({
        orden: this.orden(),
        offset: this.pageIndex * this.pageSize,
        limit: this.pageSize,
        categoria: this.categoriaFiltro() || undefined,
      })
      .subscribe({
        next: (r) => {
          this.publicaciones.set(r.items);
          this.total.set(r.total);
          this.cargando.set(false);
        },
        error: (e) => {
          this.cargando.set(false);
          const msg =
            e.status === 0
              ? 'No pudimos comunicarnos con el servidor. Por favor, comprobá tu conexión a internet e intentá nuevamente.'
              : (e.error?.message ?? 'Ocurrió un error al cargar las publicaciones.');
          this.aviso('Error al cargar publicaciones', msg);
        },
      });
  }

  cambiarOrden(valor: OrdenPublicaciones) {
    this.orden.set(valor);
    this.pageIndex = 0;
    this.cargar();
  }

  cambiarCategoria(cat: string) {
    this.categoriaFiltro.set(cat);
    this.pageIndex = 0;
    this.cargar();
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
          l.map((x) => (x._id === p._id ? { ...x, likesCount: r.likesCount, meGusta: r.meGusta } : x)));
      },
      error: (e) => this.aviso('Reacción no registrada', this.acciones.mensajeErrorMeGusta(e)),
    });
  }

  alternarGuardado(p: Publicacion) {
    if (this.guardandoIds().has(p._id)) return; // evita el doble clic
    this.marcarGuardando(p._id, true);
    this.acciones.alternarGuardado(p).subscribe({
      next: (estado) => {
        // El servidor es la fuente de verdad: usamos SU respuesta, creando objetos nuevos
        this.publicaciones.update((l) =>
          l.map((x) => (x._id === p._id ? { ...x, ...estado } : x)));
        this.marcarGuardando(p._id, false);
      },
      error: (e) => {
        this.marcarGuardando(p._id, false);
        if (e.status === 401) return; // ya lo maneja el interceptor
        if (e.status === 404) {
          this.acciones.avisarQueNoExiste();
          this.cargar(); // la publicación ya no está: recargamos la página del tablero
          return;
        }
        this.aviso('No se pudo guardar', e.error?.message ?? 'No pudimos actualizar tus guardados. Intentá nuevamente.');
      },
    });
  }

  private marcarGuardando(id: string, enCurso: boolean) {
    this.guardandoIds.update((s) => {
      const copia = new Set(s); // Set nuevo: la signal detecta el cambio
      if (enCurso) copia.add(id);
      else copia.delete(id);
      return copia;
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
      error: (e) => this.aviso('No se pudo eliminar', this.acciones.mensajeErrorEliminar(e)),
    });
  }

  nueva() {
    this.dialog
      .open(CrearPublicacion)
      .afterClosed()
      .subscribe((creada) => {
        if (creada) {
          this.pageIndex = 0;
          this.cargar();
          this.dialog.open(ModalMensaje, {
            data: {
              titulo: '¡Publicación creada!',
              mensaje: 'Tu publicación ha sido compartida exitosamente.',
            },
          });
        }
      });
  }

  private aviso(titulo: string, mensaje?: string) {
    this.acciones.aviso(titulo, mensaje);
  }
}
