import { DatePipe, TitleCasePipe } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { Compartidor, Publicacion } from '../../models/publicacion';
import { TiempoRelativoPipe } from '../../pipes/tiempo-relativo-pipe';
import { TruncarPipe } from '../../pipes/truncar-pipe';
import { ImagenFallbackDirective } from '../../directives/imagen-fallback.directive';
import { ResaltarDirective } from '../../directives/resaltar.directive';

@Component({
  selector: 'app-publicacion-card',
  imports: [
    RouterLink,
    MatCardModule,
    MatButtonModule,
    MatChipsModule,
    DatePipe,
    TitleCasePipe,
    TiempoRelativoPipe,
    TruncarPipe,
    ImagenFallbackDirective,
    ResaltarDirective,
  ],
  templateUrl: './publicacion-card.html',
  styleUrl: './publicacion-card.scss',
})
export class PublicacionCard {
  @Input({ required: true }) publicacion!: Publicacion;
  @Input() puedeEliminar = false;
  @Input() guardando = false; // la página avisa que la petición de guardar está en curso
  // Opcionales: solo los pasa la pantalla Compartidos. Si no vienen, la tarjeta se ve como siempre.
  @Input() compartidoPor?: Compartidor[];
  @Input() totalCompartidores = 0;

  // Cuántas personas la compartieron (si el total no vino, se cuentan las de la lista)
  get cantidadCompartidores(): number {
    return this.totalCompartidores || this.compartidoPor?.length || 0;
  }
  @Output() alternarMeGusta = new EventEmitter<Publicacion>();
  // La tarjeta NO llama a la API: solo avisa a la página, que decide qué hacer
  @Output() alternarGuardado = new EventEmitter<Publicacion>();
  @Output() eliminar = new EventEmitter<Publicacion>();
}
