import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type GuardadoDocument = HydratedDocument<Guardado>;

// Un documento = "este usuario guardó esta publicación". Solo nos interesa cuándo lo guardó.
@Schema({ collection: 'guardados', timestamps: { createdAt: true, updatedAt: false } })
export class Guardado {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) usuario: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Publicacion', required: true }) publicacion: Types.ObjectId;
  createdAt?: Date;
}
export const GuardadoSchema = SchemaFactory.createForClass(Guardado);

// Impide que el mismo usuario guarde dos veces la misma publicación (la base de datos lo garantiza)
GuardadoSchema.index({ usuario: 1, publicacion: 1 }, { unique: true });
// Para la futura pantalla "Guardados": los de un usuario, del más reciente al más viejo
GuardadoSchema.index({ usuario: 1, createdAt: -1 });
