import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type PublicacionDocument = HydratedDocument<Publicacion>;

@Schema({ timestamps: true })
export class Publicacion {
  @Prop({ required: true, trim: true, maxlength: 100 }) titulo: string;
  @Prop({ required: true, trim: true, maxlength: 500 }) mensaje: string;
  @Prop({
    type: String,
    enum: ['idea', 'proyecto', 'consejo', 'solucion'],
    default: 'idea',
    index: true,
  })
  categoria: string;
  @Prop() imagenUrl?: string;
  @Prop() imagenPublicId?: string;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true }) autor: Types.ObjectId;
  @Prop({ default: 0, index: true }) likesCount: number; // para ordenar por me gusta
  @Prop({ default: 0, index: true }) comentariosCount: number; // contador de comentarios
  @Prop({ default: 0, index: true }) guardadosCount: number; // contador de guardados (para ordenar a futuro)
  @Prop({ default: 0, index: true }) compartidosCount: number; // contador de compartidos (para ordenar a futuro)
  @Prop({ default: true, index: true }) activa: boolean; // baja lógica
}
export const PublicacionSchema = SchemaFactory.createForClass(Publicacion);