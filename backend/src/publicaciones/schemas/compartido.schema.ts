import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CompartidoDocument = HydratedDocument<Compartido>;

// Un documento = "el usuario DE le compartió esta PUBLICACION al usuario PARA".
// Solo interesa cuándo se compartió: no se edita nunca.
@Schema({ collection: 'compartidos', timestamps: { createdAt: true, updatedAt: false } })
export class Compartido {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) de: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) para: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Publicacion', required: true }) publicacion: Types.ObjectId;
  createdAt?: Date;
}
export const CompartidoSchema = SchemaFactory.createForClass(Compartido);

// Impide compartir dos veces la misma publicación con la misma persona (lo garantiza la base)
CompartidoSchema.index({ de: 1, para: 1, publicacion: 1 }, { unique: true });
// Para la futura pantalla "Compartidos": lo que me compartieron, del más reciente al más viejo
CompartidoSchema.index({ para: 1, createdAt: -1 });
